/// <reference types="@figma/plugin-typings" />

import { invariant } from "es-toolkit";
import { SmpNodeResolver } from "./smp-node-resolver.class";
import type { SmpPluginTypes } from "./smp-plugin-types.namespace";
import { SmpPluginUtils } from "./smp-plugin-utils.class";
import { SmpSetCharacters } from "./smp-set-characters.class";

type SmpCornerRadiiNode = SceneNode & {
  cornerRadius: number;
  topLeftRadius?: number;
  topRightRadius?: number;
  bottomRightRadius?: number;
  bottomLeftRadius?: number;
};

interface SmpOverrideResult {
  success: boolean;
  instanceId: string;
  instanceName: string;
  appliedCount?: number;
  message?: string;
}

interface SmpOverrideSummary {
  success: boolean;
  message: string;
  totalCount?: number;
  results?: SmpOverrideResult[];
}

interface SmpResolvedNodes {
  nodes: SceneNode[];
  notFoundIds: string[];
}

const SMP_DEFAULT_EXPORT_FORMAT = "PNG" as const;
const SMP_EXPORT_MIME_TYPES = new Map<string, string>([
  ["PNG", "image/png"],
  ["JPG", "image/jpeg"],
  ["SVG", "image/svg+xml"],
  ["PDF", "application/pdf"],
]);
const SMP_VALID_SCALE_MODES = new Set<string>(["FILL", "FIT", "CROP", "TILE"]);
const SMP_CORNER_KEYS = [
  "topLeftRadius",
  "topRightRadius",
  "bottomRightRadius",
  "bottomLeftRadius",
] as const;

export class SmpNodeEditor {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static async deleteNode(params?: SmpPluginTypes.NodeParams) {
    const node = await SmpNodeResolver.requireNode(params?.nodeId);
    const nodeInfo = { id: node.id, name: node.name, type: node.type };
    node.remove();
    return nodeInfo;
  }

  static async exportNodeAsImage(params?: SmpPluginTypes.ExportImageParams) {
    const { nodeId, scale = 1 } = params ?? {};
    invariant(nodeId, "Missing nodeId parameter");
    const format = params?.format ?? SMP_DEFAULT_EXPORT_FORMAT;
    const mimeType = SMP_EXPORT_MIME_TYPES.get(format);
    invariant(mimeType, `Unsupported export format: ${format}`);
    const node = await SmpNodeResolver.requireExportableNode(nodeId);

    try {
      if (format === "SVG") {
        const svg = await node.exportAsync({ format: "SVG_STRING" });
        return { nodeId, format, scale, mimeType, svg };
      }

      const settings = this._buildExportSettings(format, scale);
      const bytes = await node.exportAsync(settings);

      return {
        nodeId,
        format,
        scale,
        mimeType,
        imageData: SmpPluginUtils.uint8ArrayToBase64(bytes),
      };
    } catch (error) {
      throw new Error(`Error exporting node as image: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  static async exportNodesAsSvg(nodeIds: string[]) {
    const results: SmpPluginTypes.ExportSvgEntry[] = [];
    let successCount = 0;

    for (const nodeId of nodeIds) {
      try {
        const node = await SmpNodeResolver.requireExportableNode(nodeId);
        const svg = await node.exportAsync({ format: "SVG_STRING" });
        results.push({ nodeId, name: node.name, svg });
        successCount += 1;
      } catch (error) {
        results.push({ nodeId, error: SmpPluginUtils.toErrorMessage(error) });
      }
    }

    return {
      totalCount: nodeIds.length,
      successCount,
      errorCount: nodeIds.length - successCount,
      results,
    };
  }

  static async getSourceInstanceData(
    sourceInstanceId?: string,
  ): Promise<SmpPluginTypes.SourceInstanceData> {
    try {
      invariant(sourceInstanceId, "Missing source instance ID");
      const sourceInstance = await figma.getNodeByIdAsync(sourceInstanceId);
      invariant(
        sourceInstance,
        "Source instance not found. The original instance may have been deleted.",
      );
      invariant(sourceInstance.type === "INSTANCE", "Source node is not a component instance.");
      const mainComponent = await sourceInstance.getMainComponentAsync();
      invariant(mainComponent, "Failed to get main component from source instance.");

      return {
        success: !0,
        sourceInstance,
        mainComponent,
        overrides: sourceInstance.overrides || [],
      };
    } catch (error) {
      return { success: !1, message: SmpPluginUtils.toErrorMessage(error) };
    }
  }

  static async getValidTargetInstances(
    targetNodeIds: string[],
  ): Promise<SmpPluginTypes.TargetInstancesResult> {
    try {
      invariant(Array.isArray(targetNodeIds), "Invalid target node IDs provided");
      invariant(targetNodeIds.length > 0, "No instances provided");
      const nodes = await Promise.all(targetNodeIds.map((id) => figma.getNodeByIdAsync(id)));
      const targetInstances = nodes.filter((node): node is InstanceNode =>
        node?.type === "INSTANCE",
      );
      invariant(targetInstances.length > 0, "No valid instances provided");
      return { success: !0, message: "Valid target instances provided", targetInstances };
    } catch (error) {
      return { success: !1, message: SmpPluginUtils.toErrorMessage(error) };
    }
  }

  static async moveNode(params?: SmpPluginTypes.MoveNodeParams) {
    const { x, y } = params ?? {};
    invariant(x !== undefined && y !== undefined, "Missing x or y parameters");
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = await SmpNodeResolver.requirePositionableNode(params.nodeId);
    node.x = x;
    node.y = y;
    return { id: node.id, name: node.name, x: node.x, y: node.y };
  }

  static async renameNode(params?: SmpPluginTypes.RenameNodeParams) {
    const { name } = params ?? {};
    invariant(name !== undefined && name !== null, "Missing name parameter");
    const node = await SmpNodeResolver.requireNode(params?.nodeId);
    const previousName = node.name;

    try {
      node.name = String(name);
    } catch (error) {
      throw new Error(`Cannot rename node: ${SmpPluginUtils.toErrorMessage(error)}`);
    }

    return { id: node.id, previousName, name: node.name };
  }

  static async resizeNode(params?: SmpPluginTypes.ResizeNodeParams) {
    const { width, height } = params ?? {};
    invariant(width !== undefined && height !== undefined, "Missing width or height parameters");
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = await SmpNodeResolver.requireResizableNode(params.nodeId);
    node.resize(width, height);
    return { id: node.id, name: node.name, width: node.width, height: node.height };
  }

  static async setCornerRadius(params?: SmpPluginTypes.CornerRadiusParams) {
    const { radius, corners } = params ?? {};
    invariant(radius !== undefined, "Missing radius parameter");
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = await SmpNodeResolver.requireCornerRadiusNode(params.nodeId);
    this._applyCornerRadii(node, radius, corners);
    return { id: node.id, name: node.name, ...this._cornerRadiiInfo(node) };
  }

  static async setFillColor(params?: SmpPluginTypes.FillColorParams) {
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = await SmpNodeResolver.requireFillNode(params.nodeId);
    const paintStyle = SmpPluginUtils.toSolidPaint(params?.color ?? {});
    node.fills = [paintStyle];
    return { id: node.id, name: node.name, fills: [paintStyle] };
  }

  static async setFocus(params?: SmpPluginTypes.NodeParams) {
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = await figma.getNodeByIdAsync(params.nodeId);
    invariant(
      node && node.type !== "DOCUMENT" && node.type !== "PAGE",
      `Node with ID ${params.nodeId} not found`,
    );
    figma.currentPage.selection = [node];
    figma.viewport.scrollAndZoomIntoView([node]);
    return {
      success: !0,
      name: node.name,
      id: node.id,
      message: `Focused on node "${node.name}"`,
    };
  }

  static async setImageFill(params?: SmpPluginTypes.ImageFillParams) {
    const { imageBase64, scaleMode = "FILL" } = params ?? {};
    invariant(imageBase64, "Missing imageBase64 parameter");
    invariant(
      SMP_VALID_SCALE_MODES.has(scaleMode),
      `Invalid scaleMode: ${scaleMode}. Must be one of: ${[...SMP_VALID_SCALE_MODES].join(", ")}`,
    );

    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = await SmpNodeResolver.requireFillNode(params.nodeId);
    const image = this._createImage(SmpPluginUtils.base64ToUint8Array(imageBase64));
    node.fills = [{ type: "IMAGE", imageHash: image.hash, scaleMode }];
    const { width, height } = await this._imageSize(image);

    return {
      id: node.id,
      name: node.name,
      imageHash: image.hash,
      scaleMode,
      imageWidth: width,
      imageHeight: height,
    };
  }

  static async setInstanceOverrides(
    targetInstances: InstanceNode[],
    sourceResult: SmpPluginTypes.SourceInstanceData,
  ): Promise<SmpOverrideSummary | { success: boolean; message: string }> {
    const results: SmpOverrideResult[] = [];
    let totalAppliedCount = 0;

    try {
      const { sourceInstance, mainComponent, overrides = [] } = sourceResult;
      invariant(sourceInstance && mainComponent, "Missing source instance or main component");
      console.log(`Processing ${targetInstances.length} instances with ${overrides.length} overrides`);
      console.log(`Source instance: ${sourceInstance.id}, Main component: ${mainComponent.id}`);
      console.log(`Overrides:`, overrides);

      for (const targetInstance of targetInstances) {
        totalAppliedCount += await this._processTargetInstance(results, targetInstance, sourceResult);
      }

      return this._summariseOverrides(results, totalAppliedCount);
    } catch (error) {
      console.error("Error in setInstanceOverrides:", error);
      const message = `Error: ${SmpPluginUtils.toErrorMessage(error)}`;
      figma.notify(message);
      return { success: !1, message };
    }
  }

  static async setParent(params?: SmpPluginTypes.SetParentParams) {
    const { nodeId, parentId, x, y, index } = params ?? {};
    invariant(nodeId, "Missing nodeId parameter");
    invariant(parentId, "Missing parentId parameter");
    const node = await SmpNodeResolver.requireNode(nodeId);
    const parentNode = await figma.getNodeByIdAsync(parentId);
    invariant(parentNode, `Parent node not found with ID: ${parentId}`);
    invariant(
      "appendChild" in parentNode,
      `Parent node does not support children: ${parentId}`,
    );
    const parent = parentNode as ChildrenMixin & BaseNode;
    this._assertNoCycle(parent, node.id);

    const absolute = this._absolutePosition(node);
    this._insertNode(parent, node, index);
    this._setPositionAfterReparent(node, parent, absolute, x, y);
    return this._parentResult(node, parent);
  }

  static async setSelections(params?: SmpPluginTypes.NodeIdsParams) {
    invariant(
      Array.isArray(params?.nodeIds),
      "Missing or invalid nodeIds parameter",
    );
    const nodeIds = params?.nodeIds ?? [];
    invariant(nodeIds.length > 0, "nodeIds array cannot be empty");

    const { nodes, notFoundIds } = await this._resolveNodes(nodeIds);
    invariant(
      nodes.length > 0,
      `No valid nodes found for the provided IDs: ${nodeIds.join(", ")}`,
    );

    figma.currentPage.selection = nodes;
    figma.viewport.scrollAndZoomIntoView(nodes);
    const suffix = notFoundIds.length > 0 ? ` (${notFoundIds.length} not found)` : "";

    return {
      success: !0,
      count: nodes.length,
      selectedNodes: nodes.map((node) => ({ name: node.name, id: node.id })),
      notFoundIds,
      message: `Selected ${nodes.length} nodes${suffix}`,
    };
  }

  static async setStrokeColor(params?: SmpPluginTypes.StrokeColorParams) {
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = await SmpNodeResolver.requireStrokeNode(params.nodeId);
    const paintStyle = SmpPluginUtils.toSolidPaint(params?.color ?? {});
    node.strokes = [paintStyle];
    const strokeWeight = this._setStrokeWeight(node, params?.weight ?? 1);
    return { id: node.id, name: node.name, strokes: node.strokes, strokeWeight };
  }

  static async setTextContent(params?: SmpPluginTypes.TextContentParams) {
    invariant(params?.text !== undefined, "Missing text parameter");
    const node = await SmpNodeResolver.requireTextNode(params?.nodeId);
    const text = params.text;

    try {
      await figma.loadFontAsync(node.fontName as FontName);
      await SmpSetCharacters.setCharacters(node, text);
      return { id: node.id, name: node.name, characters: node.characters, fontName: node.fontName };
    } catch (error) {
      throw new Error(`Error setting text content: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  static async setInstanceProperties(params?: SmpPluginTypes.SetInstancePropertiesParams) {
    const { instanceNodeId, properties, dryRun = false } = params ?? {};
    invariant(instanceNodeId, "Missing instanceNodeId parameter");
    invariant(properties && typeof properties === "object" && !Array.isArray(properties), "Missing or invalid properties parameter");
    const entries = Object.entries(properties);
    invariant(entries.length > 0, "At least one property is required");

    const instance = await SmpNodeResolver.requireInstanceNode(instanceNodeId);
    const currentProps = instance.componentProperties ?? {};
    const availableKeys = Object.keys(currentProps);
    const changes = entries.map(([property, to]) => {
      invariant(
        Object.prototype.hasOwnProperty.call(currentProps, property),
        `Unknown property "${property}" on instance "${instance.name}". Available properties: ${availableKeys.join(", ") || "none"}`,
      );
      const from = currentProps[property]?.value;
      return { property, from, to, changed: from !== to };
    });
    const wouldApplyCount = changes.filter((change) => change.changed).length;

    if (dryRun) {
      return {
        dryRun: true,
        instanceId: instance.id,
        instanceName: instance.name,
        changes,
        wouldApplyCount,
      };
    }

    try {
      instance.setProperties(properties);
      return {
        dryRun: false,
        instanceId: instance.id,
        instanceName: instance.name,
        changes,
        appliedCount: wouldApplyCount,
      };
    } catch (error) {
      throw new Error(`Error setting instance properties: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  static async swapInstanceComponent(params?: SmpPluginTypes.SwapInstanceComponentParams) {
    const { instanceNodeId, componentId, dryRun = false } = params ?? {};
    invariant(instanceNodeId, "Missing instanceNodeId parameter");
    invariant(componentId, "Missing componentId parameter");
    const instance = await figma.getNodeByIdAsync(instanceNodeId);
    invariant(instance, `Instance node not found with ID: ${instanceNodeId}`);
    invariant(
      instance.type === "INSTANCE",
      `Node ${instanceNodeId} is not an INSTANCE (got type: ${instance.type})`,
    );
    const component = await figma.getNodeByIdAsync(componentId);
    invariant(component, `Component node not found with ID: ${componentId}`);
    invariant(
      component.type === "COMPONENT",
      `Node ${componentId} is not a COMPONENT (got type: ${component.type})`,
    );

    const currentMain = typeof instance.getMainComponentAsync === "function"
      ? await instance.getMainComponentAsync()
      : null;
    const fromComponent = currentMain ? { id: currentMain.id, name: currentMain.name } : null;
    const toComponent = { id: component.id, name: component.name };
    const wouldSwap = currentMain?.id !== component.id;

    if (dryRun) {
      return {
        dryRun: true,
        instanceId: instance.id,
        instanceName: instance.name,
        componentId: component.id,
        componentName: component.name,
        fromComponent,
        toComponent,
        wouldSwap,
      };
    }

    try {
      instance.swapComponent(component);
      return {
        dryRun: false,
        instanceId: instance.id,
        instanceName: instance.name,
        componentId: component.id,
        componentName: component.name,
        fromComponent,
        toComponent,
        wouldSwap,
      };
    } catch (error) {
      throw new Error(`Error swapping instance component: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static _absolutePosition(node: BaseNode): { x: number; y: number } | undefined {
    if (!("absoluteTransform" in node)) return undefined;
    return { x: node.absoluteTransform[0][2], y: node.absoluteTransform[1][2] };
  }

  private static _buildExportSettings(
    format: Exclude<SmpPluginTypes.ExportFormat, "SVG">,
    scale: number,
  ): ExportSettings {
    return format === "PDF"
      ? { format: "PDF" }
      : { format, constraint: { type: "SCALE", value: scale } };
  }

  private static _applyCharacters(
    sourceNode: SceneNode,
    overrideNode: SceneNode,
  ): Promise<boolean> {
    const isText = overrideNode.type === "TEXT" && sourceNode.type === "TEXT";
    if (!isText) return Promise.resolve(!1);

    return (async () => {
      await figma.loadFontAsync(overrideNode.fontName as FontName);
      overrideNode.characters = sourceNode.characters;
      return !0;
    })();
  }

  private static _applyComponentProperties(
    sourceNode: SceneNode,
    overrideNode: SceneNode,
  ): boolean {
    const source = sourceNode as unknown as { componentProperties?: ComponentProperties };
    const target = overrideNode as unknown as {
      componentProperties?: ComponentProperties;
      setProperties?: (properties: Record<string, string | boolean>) => void;
    };
    if (!source.componentProperties || !target.componentProperties || !target.setProperties) {
      return !1;
    }

    const sourceProperties = source.componentProperties;
    const properties: Record<string, string | boolean> = {};
    Object.keys(sourceProperties).forEach((key) => {
      properties[key] = sourceProperties[key].value;
    });
    target.setProperties(properties);
    return !0;
  }

  private static _applyCornerRadii(
    node: SmpCornerRadiiNode,
    radius: number,
    corners?: boolean[],
  ): void {
    const useIndividual = Array.isArray(corners)
      && corners.length === 4
      && "topLeftRadius" in node;
    if (!useIndividual) {
      node.cornerRadius = radius;
      return;
    }

    const record = node as unknown as Record<string, unknown>;
    SMP_CORNER_KEYS.forEach((key, index) => {
      if (corners?.[index]) record[key] = radius;
    });
  }

  private static _applyOverride(
    targetInstance: InstanceNode,
    sourceInstance: InstanceNode,
    override: SmpPluginTypes.InstanceOverride,
  ): Promise<boolean> {
    if (!override.id || !override.overriddenFields || override.overriddenFields.length === 0) {
      return Promise.resolve(!1);
    }

    return (async () => {
      const overrideNodeId = override.id.replace(sourceInstance.id, targetInstance.id);
      const overrideNode = await figma.getNodeByIdAsync(overrideNodeId);
      if (!overrideNode || overrideNode.type === "DOCUMENT" || overrideNode.type === "PAGE") {
        console.log(`Override node not found: ${overrideNodeId}`);
        return !1;
      }

      const sourceNode = await figma.getNodeByIdAsync(override.id);
      if (!sourceNode || sourceNode.type === "DOCUMENT" || sourceNode.type === "PAGE") {
        console.log(`Source node not found: ${override.id}`);
        return !1;
      }

      return this._applyOverrideFields(sourceNode, overrideNode, override.overriddenFields);
    })();
  }

  private static async _applyOverrideFields(
    sourceNode: SceneNode,
    overrideNode: SceneNode,
    fields: readonly string[],
  ): Promise<boolean> {
    let fieldApplied = !1;

    for (const field of fields) {
      try {
        fieldApplied = (await this._applySingleField(sourceNode, overrideNode, field)) || fieldApplied;
      } catch (error) {
        console.error(`Error applying field ${field}:`, error);
      }
    }

    return fieldApplied;
  }

  private static async _applyOverrides(
    targetInstance: InstanceNode,
    sourceResult: SmpPluginTypes.SourceInstanceData,
  ): Promise<number> {
    const { sourceInstance, overrides = [] } = sourceResult;
    invariant(sourceInstance, "Missing source instance");
    let appliedCount = 0;

    for (const override of overrides) {
      const applied = await this._applyOverride(targetInstance, sourceInstance, override);
      appliedCount += Number(applied);
    }

    return appliedCount;
  }

  private static async _applySingleField(
    sourceNode: SceneNode,
    overrideNode: SceneNode,
    field: string,
  ): Promise<boolean> {
    const handlers = new Map<string, () => Promise<boolean>>([
      ["characters", () => this._applyCharacters(sourceNode, overrideNode)],
      ["componentProperties", () => Promise.resolve(this._applyComponentProperties(sourceNode, overrideNode))],
    ]);
    const handled = await (handlers.get(field)?.() ?? Promise.resolve(!1));
    return handled || this._assignDirectField(sourceNode, overrideNode, field);
  }

  private static _assertNoCycle(parentNode: BaseNode, nodeId: string): void {
    let ancestor: BaseNode | null = parentNode;
    while (ancestor) {
      invariant(ancestor.id !== nodeId, "Cannot move a node into its own subtree");
      ancestor = ancestor.parent;
    }
  }

  private static _assignDirectField(
    sourceNode: SceneNode,
    overrideNode: SceneNode,
    field: string,
  ): boolean {
    if (!(field in overrideNode)) return !1;
    const target = overrideNode as unknown as Record<string, unknown>;
    const source = sourceNode as unknown as Record<string, unknown>;
    target[field] = source[field];
    return !0;
  }

  private static _buildOverrideResult(
    targetInstance: InstanceNode,
    appliedCount: number,
  ): SmpOverrideResult {
    const base = { instanceId: targetInstance.id, instanceName: targetInstance.name };
    const success = appliedCount > 0;
    return success
      ? { ...base, success: !0, appliedCount }
      : { ...base, success: !1, message: "No overrides were applied" };
  }

  private static _cornerRadiiInfo(node: SmpCornerRadiiNode) {
    const record = node as unknown as Record<string, number | undefined>;
    return {
      cornerRadius: node.cornerRadius,
      topLeftRadius: "topLeftRadius" in node ? record["topLeftRadius"] : undefined,
      topRightRadius: "topRightRadius" in node ? record["topRightRadius"] : undefined,
      bottomRightRadius: "bottomRightRadius" in node ? record["bottomRightRadius"] : undefined,
      bottomLeftRadius: "bottomLeftRadius" in node ? record["bottomLeftRadius"] : undefined,
    };
  }

  private static _createImage(bytes: Uint8Array): Image {
    try {
      return figma.createImage(bytes);
    } catch (error) {
      throw new Error(
        "Figma rejected the image (supported: PNG/JPG/GIF/WEBP up to 4096x4096): "
          + SmpPluginUtils.toErrorMessage(error),
      );
    }
  }

  private static _imageSize(image: Image): Promise<{ width?: number; height?: number }> {
    // Size lookup is informational only.
    return image.getSizeAsync().catch(() => ({}));
  }

  private static _insertNode(
    parent: ChildrenMixin & BaseNode,
    node: SceneNode,
    index?: number,
  ): void {
    if (index === undefined) {
      parent.appendChild(node);
      return;
    }

    parent.insertChild(index, node);
  }

  private static _parentResult(node: SceneNode, parentNode: ChildrenMixin & BaseNode) {
    const position = node as unknown as { x?: number; y?: number };
    return {
      id: node.id,
      name: node.name,
      parentId: parentNode.id,
      parentName: parentNode.name,
      x: position.x,
      y: position.y,
      index: parentNode.children.indexOf(node),
    };
  }

  private static async _processTargetInstance(
    results: SmpOverrideResult[],
    targetInstance: InstanceNode,
    sourceResult: SmpPluginTypes.SourceInstanceData,
  ): Promise<number> {
    try {
      const swapError = this._swapComponent(targetInstance, sourceResult.mainComponent);
      if (swapError) {
        results.push({
          success: !1,
          instanceId: targetInstance.id,
          instanceName: targetInstance.name,
          message: `Error: ${swapError}`,
        });
      }

      const appliedCount = await this._applyOverrides(targetInstance, sourceResult);
      results.push(this._buildOverrideResult(targetInstance, appliedCount));
      return appliedCount;
    } catch (error) {
      console.error(`Error processing instance "${targetInstance.name}":`, error);
      results.push({
        success: !1,
        instanceId: targetInstance.id,
        instanceName: targetInstance.name,
        message: `Error: ${SmpPluginUtils.toErrorMessage(error)}`,
      });
      return 0;
    }
  }

  private static _resolveNodes(nodeIds: string[]): Promise<SmpResolvedNodes> {
    return Promise.all(nodeIds.map((id) => figma.getNodeByIdAsync(id))).then((entries) => {
      const nodes: SceneNode[] = [];
      const notFoundIds: string[] = [];
      entries.forEach((node, index) => {
        if (!node) {
          notFoundIds.push(nodeIds[index]);
          return;
        }
        if (node.type !== "DOCUMENT" && node.type !== "PAGE") nodes.push(node);
      });
      return { nodes, notFoundIds };
    });
  }

  private static _setPositionAfterReparent(
    node: SceneNode,
    parentNode: BaseNode,
    absolute: { x: number; y: number } | undefined,
    x?: number,
    y?: number,
  ): void {
    const position = node as unknown as { x?: number; y?: number };
    if (x !== undefined && y !== undefined) {
      position.x = x;
      position.y = y;
      return;
    }
    if (!absolute || position.x === undefined || position.y === undefined) return;

    const parentAbsolute = this._absolutePosition(parentNode);
    position.x = absolute.x - (parentAbsolute?.x ?? 0);
    position.y = absolute.y - (parentAbsolute?.y ?? 0);
  }

  private static _setStrokeWeight(node: SceneNode, weight: number): number | undefined {
    const target = node as unknown as { strokeWeight?: number };
    if (!("strokeWeight" in node)) return undefined;
    target.strokeWeight = weight;
    return target.strokeWeight;
  }

  private static _summariseOverrides(
    results: SmpOverrideResult[],
    totalAppliedCount: number,
  ): SmpOverrideSummary {
    const hasApplied = totalAppliedCount > 0;
    const instanceCount = results.filter((result) => result.success).length;
    const message = hasApplied
      ? `Applied ${totalAppliedCount} overrides to ${instanceCount} instances`
      : "No overrides applied to any instance";
    figma.notify(message);

    if (hasApplied) return { success: !0, message, totalCount: totalAppliedCount, results };
    return { success: !1, message, results };
  }

  private static _swapComponent(
    targetInstance: InstanceNode,
    mainComponent?: ComponentNode,
  ): string | undefined {
    try {
      invariant(mainComponent, "Missing main component");
      targetInstance.swapComponent(mainComponent);
      console.log(`Swapped component for instance "${targetInstance.name}"`);
      return undefined;
    } catch (error) {
      console.error(`Error swapping component for instance "${targetInstance.name}":`, error);
      return SmpPluginUtils.toErrorMessage(error);
    }
  }
}
