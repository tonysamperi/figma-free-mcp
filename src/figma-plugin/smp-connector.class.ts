/// <reference types="@figma/plugin-typings" />

import { invariant } from "es-toolkit";
import { SmpCommandNames } from "./smp-command-names.enum";
import type { SmpPluginTypes } from "./smp-plugin-types.namespace";
import { SmpPluginUtils } from "./smp-plugin-utils.class";
import { SmpProgressReporter } from "./smp-progress-reporter.class";
import { SmpProgressStatuses } from "./smp-progress-statuses.enum";

const SMP_CURSOR_SVG = `<svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M16 8V35.2419L22 28.4315L27 39.7823C27 39.7823 28.3526 40.2722 29 39.7823C29.6474 39.2924 30.2913 38.3057 30 37.5121C28.6247 33.7654 25 26.1613 25 26.1613H32L16 8Z" fill="#202125" />
</svg>`;
const SMP_CURSOR_NODE_NAME = "TTF_Connector / Mouse Cursor";
const SMP_CURSOR_SIZE = 48;
const SMP_CONNECTOR_NO_DEFAULT_MESSAGE =
  'No default connector set. Please try one of the following options to create connections:\n1. Create a connector in FigJam and copy/paste it to your current page, then run the "set_default_connector" command.\n2. Select an existing connector on the current page, then run the "set_default_connector" command.';

type SmpConnectionResult =
  | {
      id: string;
      originalStartNodeId: string;
      originalEndNodeId: string;
      usedStartNodeId: string;
      usedEndNodeId: string;
      text: string;
    }
  | {
      id: string;
      startNodeId: string;
      endNodeId: string;
      text: string;
      textError: string;
    }
  | { error: string; connectionInfo: SmpPluginTypes.ConnectionEntry };

export class SmpConnector {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────

  static async createConnections(params?: SmpPluginTypes.CreateConnectionsParams) {
    const connections = params?.connections;
    invariant(connections && Array.isArray(connections), "Missing or invalid connections parameter");
    const commandId = SmpPluginUtils.generateCommandId();
    const totalCount = connections.length;
    await SmpProgressReporter.report(
      commandId, SmpCommandNames.CREATE_CONNECTIONS, SmpProgressStatuses.STARTED,
      0, totalCount, 0, `Starting to create ${totalCount} connections`,
    );

    const defaultConnector = await this._requireStoredDefaultConnector();
    const results: SmpConnectionResult[] = [];
    const state = { processedCount: 0 };
    for (const connection of connections) {
      await this._runConnectionStep(
        connection, defaultConnector, commandId, totalCount, results, state,
      );
    }

    await SmpProgressReporter.report(
      commandId, SmpCommandNames.CREATE_CONNECTIONS, SmpProgressStatuses.COMPLETED,
      1, totalCount, totalCount, `Completed creating ${results.length} connections`,
    );
    return { success: !0, count: results.length, connections: results };
  }

  static async setDefaultConnector(params?: SmpPluginTypes.DefaultConnectorParams) {
    const connectorId = params?.connectorId;
    if (connectorId) return this._setConnectorById(connectorId);
    const existing = await this._findStoredDefaultConnector();
    if (existing) return existing;
    return this._autoSelectDefaultConnector();
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────

  private static async _autoSelectDefaultConnector() {
    try {
      const connectors = figma.currentPage.findAllWithCriteria({
        types: ["CONNECTOR"],
      });
      invariant(
        connectors && connectors.length > 0,
        "No connector found in the current page. Please create a connector in Figma first or specify a connector ID.",
      );
      const autoFoundId = connectors[0].id;
      await figma.clientStorage.setAsync("defaultConnectorId", autoFoundId);
      return {
        success: !0,
        message: `Automatically found and set default connector to: ${autoFoundId}`,
        connectorId: autoFoundId,
        autoSelected: !0,
      };
    } catch (error) {
      throw new Error(`Failed to find a connector: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  private static async _createConnection(
    connection: SmpPluginTypes.ConnectionEntry,
    defaultConnector: ConnectorNode,
  ): Promise<SmpConnectionResult> {
    const { startNodeId: originalStartId, endNodeId: originalEndId, text } = connection;
    const startId = await this._resolveEndpoint(originalStartId, "start");
    const endId = await this._resolveEndpoint(originalEndId, "end");

    const clonedConnector = defaultConnector.clone();
    clonedConnector.name = `TTF_Connector/${startId}/${endId}`;
    clonedConnector.connectorStart = { endpointNodeId: startId, magnet: "AUTO" };
    clonedConnector.connectorEnd = { endpointNodeId: endId, magnet: "AUTO" };

    if (text) {
      const textError = await this._setConnectorText(defaultConnector, clonedConnector, text);
      if (textError) {
        return {
          id: clonedConnector.id, startNodeId: originalStartId,
          endNodeId: originalEndId, text: "", textError,
        };
      }
    }

    return {
      id: clonedConnector.id, originalStartNodeId: originalStartId,
      originalEndNodeId: originalEndId, usedStartNodeId: startId,
      usedEndNodeId: endId, text: text || "",
    };
  }

  private static async _createCursorNode(
    targetNodeId: string,
  ): Promise<{ id: string | null; node: FrameNode | null; error?: string }> {
    try {
      const targetNode = await figma.getNodeByIdAsync(targetNodeId);
      invariant(targetNode, "Target node not found");
      const parentNode = await this._resolveCursorParent(targetNodeId.split(";")[0]);

      const importedNode = await figma.createNodeFromSvg(SMP_CURSOR_SVG);
      invariant(importedNode?.id, "Failed to create imported cursor node");
      importedNode.name = SMP_CURSOR_NODE_NAME;
      importedNode.resize(SMP_CURSOR_SIZE, SMP_CURSOR_SIZE);
      this._styleCursorVector(importedNode);

      parentNode.appendChild(importedNode);
      if ("layoutMode" in parentNode && parentNode.layoutMode !== "NONE") {
        importedNode.layoutPositioning = "ABSOLUTE";
      }
      this._positionCursor(importedNode, targetNode, parentNode);
      return { id: importedNode.id, node: importedNode };
    } catch (error) {
      console.error("Error creating cursor from SVG:", error);
      return { id: null, node: null, error: SmpPluginUtils.toErrorMessage(error) };
    }
  }

  private static async _findStoredDefaultConnector() {
    try {
      const stored = (await figma.clientStorage.getAsync("defaultConnectorId")) as unknown;
      if (typeof stored !== "string" || !stored) return null;
      return await this._validateStoredConnector(stored);
    } catch (error) {
      console.log(
        `Error checking for existing connector: ${SmpPluginUtils.toErrorMessage(error)}`,
      );
      return null;
    }
  }

  private static async _loadConnectorFont(
    defaultConnector: ConnectorNode,
    clonedConnector: ConnectorNode,
  ): Promise<void> {
    const fontName = defaultConnector.text?.fontName;
    try {
      if (fontName && typeof fontName === "object") {
        await figma.loadFontAsync(fontName);
        clonedConnector.text.fontName = fontName;
      } else {
        await figma.loadFontAsync({ family: "Inter", style: "Regular" });
      }
    } catch (error) {
      await this._loadFallbackConnectorFont(SmpPluginUtils.toErrorMessage(error));
    }
  }

  private static async _loadFallbackConnectorFont(
    primaryError: string,
  ): Promise<void> {
    try {
      await figma.loadFontAsync({ family: "Inter", style: "Medium" });
    } catch {
      try {
        await figma.loadFontAsync({ family: "System", style: "Regular" });
      } catch {
        throw new Error(`Failed to load any font: ${primaryError}`);
      }
    }
  }

  private static _positionCursor(
    frame: FrameNode,
    target: BaseNode,
    parent: BaseNode,
  ): void {
    if (
      "absoluteBoundingBox" in target && target.absoluteBoundingBox &&
      "absoluteBoundingBox" in parent && parent.absoluteBoundingBox
    ) {
      const targetBox = target.absoluteBoundingBox;
      const parentBox = parent.absoluteBoundingBox;
      frame.x = targetBox.x - parentBox.x + targetBox.width / 2 - SMP_CURSOR_SIZE / 2;
      frame.y = targetBox.y - parentBox.y + targetBox.height / 2 - SMP_CURSOR_SIZE / 2;
      return;
    }

    if ("x" in target && "y" in target && "width" in target && "height" in target) {
      const sizedTarget = target as unknown as SceneNode;
      frame.x = sizedTarget.x + sizedTarget.width / 2 - SMP_CURSOR_SIZE / 2;
      frame.y = sizedTarget.y + sizedTarget.height / 2 - SMP_CURSOR_SIZE / 2;
      return;
    }

    if ("x" in target && "y" in target) {
      const positionedTarget = target as unknown as SceneNode;
      frame.x = positionedTarget.x;
      frame.y = positionedTarget.y;
      return;
    }
    frame.x = 0;
    frame.y = 0;
  }

  private static _reportConnectionProgress(
    commandId: string,
    totalCount: number,
    processedCount: number,
    message: string,
  ): Promise<SmpPluginTypes.CommandProgressUpdate> {
    return SmpProgressReporter.report(
      commandId, SmpCommandNames.CREATE_CONNECTIONS, SmpProgressStatuses.IN_PROGRESS,
      processedCount / totalCount, totalCount, processedCount, message,
    );
  }

  private static async _requireStoredDefaultConnector(): Promise<ConnectorNode> {
    const stored = (await figma.clientStorage.getAsync("defaultConnectorId")) as unknown;
    invariant(typeof stored === "string" && stored.length > 0, SMP_CONNECTOR_NO_DEFAULT_MESSAGE);
    const node = await figma.getNodeByIdAsync(stored);
    invariant(node, `Default connector not found with ID: ${stored}`);
    invariant(node.type === "CONNECTOR", `Node is not a connector: ${stored}`);
    return node;
  }

  private static async _resolveCursorParent(
    parentNodeId: string,
  ): Promise<ChildrenMixin & BaseNode> {
    invariant(parentNodeId, "Could not determine parent node ID");
    let parent: BaseNode | null = await figma.getNodeByIdAsync(parentNodeId);
    invariant(parent, "Parent node not found");
    if (["INSTANCE", "COMPONENT", "COMPONENT_SET"].includes(parent.type)) {
      parent = parent.parent;
    }
    invariant(parent && "appendChild" in parent, "Parent node not found");
    return parent as unknown as ChildrenMixin & BaseNode;
  }

  private static async _resolveEndpoint(
    nodeId: string,
    role: "start" | "end",
  ): Promise<string> {
    const labels = {
      start: { lower: "start", upper: "Start" },
      end: { lower: "end", upper: "End" },
    } as const;
    const { lower, upper } = labels[role];
    let resolvedId = nodeId;

    if (nodeId.includes(";")) {
      console.log(`Nested ${lower} node detected: ${nodeId}. Creating cursor node.`);
      const cursor = await this._createCursorNode(nodeId);
      invariant(cursor.id, `Failed to create cursor node for nested ${lower} node: ${nodeId}`);
      resolvedId = cursor.id;
    }

    const node = await figma.getNodeByIdAsync(resolvedId);
    invariant(node, `${upper} node not found with ID: ${resolvedId}`);
    return resolvedId;
  }

  private static async _runConnectionStep(
    connection: SmpPluginTypes.ConnectionEntry,
    defaultConnector: ConnectorNode,
    commandId: string,
    totalCount: number,
    results: SmpConnectionResult[],
    state: { processedCount: number },
  ): Promise<void> {
    try {
      const outcome = await this._createConnection(connection, defaultConnector);
      results.push(outcome);
      if ("textError" in outcome) return;
      state.processedCount += 1;
      await this._reportConnectionProgress(
        commandId, totalCount, state.processedCount,
        `Created connection ${state.processedCount}/${totalCount}`,
      );
    } catch (error) {
      const message = SmpPluginUtils.toErrorMessage(error);
      console.error("Error creating connection", error);
      state.processedCount += 1;
      await this._reportConnectionProgress(
        commandId, totalCount, state.processedCount,
        `Error creating connection: ${message}`,
      );
      results.push({ error: message, connectionInfo: connection });
    }
  }

  private static async _setConnectorById(connectorId: string) {
    const node = await figma.getNodeByIdAsync(connectorId);
    invariant(node, `Connector node not found with ID: ${connectorId}`);
    invariant(node.type === "CONNECTOR", `Node is not a connector: ${connectorId}`);
    await figma.clientStorage.setAsync("defaultConnectorId", connectorId);
    return {
      success: !0,
      message: `Default connector set to: ${connectorId}`,
      connectorId,
    };
  }

  private static async _setConnectorText(
    defaultConnector: ConnectorNode,
    clonedConnector: ConnectorNode,
    text: string,
  ): Promise<string | null> {
    try {
      await this._loadConnectorFont(defaultConnector, clonedConnector);
      clonedConnector.text.characters = text;
      return null;
    } catch (error) {
      console.error("Error setting text:", error);
      return SmpPluginUtils.toErrorMessage(error);
    }
  }

  private static _styleCursorVector(frame: FrameNode): void {
    const cursorNode = frame.findOne((node) => node.type === "VECTOR");
    if (!cursorNode || cursorNode.type !== "VECTOR") return;
    cursorNode.fills = [{ type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1 }];
    cursorNode.strokes = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 }, opacity: 1 }];
    cursorNode.strokeWeight = 2;
    cursorNode.strokeAlign = "OUTSIDE";
    cursorNode.effects = [
      {
        type: "DROP_SHADOW",
        color: { r: 0, g: 0, b: 0, a: 0.3 },
        offset: { x: 1, y: 1 },
        radius: 2,
        spread: 0,
        visible: !0,
        blendMode: "NORMAL",
      },
    ];
  }

  private static async _validateStoredConnector(storedId: string) {
    try {
      const node = await figma.getNodeByIdAsync(storedId);
      if (node && node.type === "CONNECTOR") {
        return {
          success: !0,
          message: `Default connector is already set to: ${storedId}`,
          connectorId: storedId,
          exists: !0,
        };
      }
      console.log(`Stored connector ID ${storedId} is no longer valid, finding a new connector...`);
    } catch (error) {
      console.log(
        `Error finding stored connector: ${SmpPluginUtils.toErrorMessage(error)}. Will try to set a new one.`,
      );
    }
    return null;
  }
}
