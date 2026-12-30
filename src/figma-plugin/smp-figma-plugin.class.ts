/// <reference types="@figma/plugin-typings" />

import {invariant} from "es-toolkit";
import {SMP_DEFAULT_PORT, SMP_DOCUMENT_ID_PLUGIN_DATA_KEY} from "./smp-figma-plugin.const";
import {SmpCommandNames} from "./smp-command-names.enum";
import {SmpAnnotation} from "./smp-annotation.class";
import {SmpAutoLayout} from "./smp-auto-layout.class";
import {SmpBatchOperations} from "./smp-batch-operations.class";
import {SmpConnector} from "./smp-connector.class";
import {SmpNodeCreator} from "./smp-node-creator.class";
import {SmpNodeEditor} from "./smp-node-editor.class";
import {SmpNodeInspector} from "./smp-node-inspector.class";
import {SmpNodeResolver} from "./smp-node-resolver.class";
import type {SmpPluginTypes} from "./smp-plugin-types.namespace";
import {SmpPluginUtils} from "./smp-plugin-utils.class";
//
import {SmpCommandAccess} from "../shared/smp-command-access.class";

export class SmpFigmaPlugin {
    // ───────────────────────────────
    // 🟥 PRIVATE STATIC FIELDS
    // ───────────────────────────────
    private static _settingsReady: Promise<void> = Promise.resolve();
    private static _state = SmpFigmaPlugin._createState();

    // ───────────────────────────────
    // 🟩 PUBLIC STATIC METHODS
    // ───────────────────────────────
    static start(): void {
        figma.showUI(__html__, {width: 250, height: 250});
        figma.ui.onmessage = (message: SmpPluginTypes.PluginUiMessage) =>
            this._handleUiMessage(message);
        figma.on("run", () => figma.ui.postMessage({type: "auto-connect"}));
        this._settingsReady = this._initializeSettings();
    }

    // ───────────────────────────────
    // 🟥 PRIVATE STATIC METHODS
    // ───────────────────────────────
    private static _createState(): { documentId: string; documentName: string; serverPort: number; soundsEnabled: boolean } {
        const savedDocumentId = figma.root.getPluginData(SMP_DOCUMENT_ID_PLUGIN_DATA_KEY);
        const documentId = SmpPluginUtils.resolveDocumentId(savedDocumentId);
        if (documentId !== savedDocumentId) figma.root.setPluginData(SMP_DOCUMENT_ID_PLUGIN_DATA_KEY, documentId);
        return {documentId, documentName: figma.root.name, serverPort: SMP_DEFAULT_PORT, soundsEnabled: !0};
    }

    private static _getCommands(): Map<SmpCommandNames, (params: SmpPluginTypes.CommandParams) => Promise<unknown>> {
        const params = (value: SmpPluginTypes.CommandParams) => value ?? {};
        return new Map<SmpCommandNames, (value: SmpPluginTypes.CommandParams) => Promise<unknown>>([
            [SmpCommandNames.CLONE_NODE, (p) => SmpNodeCreator.cloneNode(params(p) as SmpPluginTypes.CloneNodeParams)],
            [SmpCommandNames.CREATE_COMPONENT_FROM_NODE, (p) => SmpNodeCreator.createComponentFromNode({nodeId: params(p).nodeId ?? ""})],
            [SmpCommandNames.CREATE_COMPONENT_INSTANCE, (p) => SmpNodeCreator.createComponentInstance(params(p) as SmpPluginTypes.ComponentInstanceParams)],
            [SmpCommandNames.CREATE_CONNECTIONS, (p) => SmpConnector.createConnections({connections: params(p).connections ?? []})],
            [SmpCommandNames.CREATE_FRAME, (p) => SmpNodeCreator.createFrame(params(p) as SmpPluginTypes.FrameParams)],
            [SmpCommandNames.CREATE_NODE_FROM_SVG, (p) => SmpNodeCreator.createNodeFromSvg(params(p) as SmpPluginTypes.SvgParams)],
            [SmpCommandNames.CREATE_RECTANGLE, (p) => SmpNodeCreator.createRectangle(params(p) as SmpPluginTypes.RectangleParams)],
            [SmpCommandNames.CREATE_SECTION, (p) => SmpNodeCreator.createSection(params(p) as SmpPluginTypes.RectangleParams)],
            [SmpCommandNames.CREATE_TEXT, (p) => SmpNodeCreator.createText(params(p) as SmpPluginTypes.TextParams)],
            [SmpCommandNames.DELETE_MULTIPLE_NODES, (p) => SmpBatchOperations.deleteMultipleNodes(params(p))],
            [SmpCommandNames.DELETE_NODE, (p) => SmpNodeEditor.deleteNode({nodeId: params(p).nodeId ?? ""})],
            [SmpCommandNames.EXPORT_NODE_AS_IMAGE, (p) => SmpNodeEditor.exportNodeAsImage({
                nodeId: params(p).nodeId ?? "",
                format: params(p).format,
                scale: params(p).scale
            })],
            [SmpCommandNames.EXPORT_NODES_AS_SVG, (p) => SmpNodeEditor.exportNodesAsSvg(this._requireNodeIds(params(p)))],
            [SmpCommandNames.FIND_COMPONENT, (p) => SmpNodeInspector.findComponent({
                query: params(p).query,
                limit: params(p).limit
            })],
            [SmpCommandNames.GET_ANNOTATIONS, (p) => SmpNodeInspector.getAnnotations({
                nodeId: params(p).nodeId,
                includeCategories: params(p).includeCategories
            })],
            [SmpCommandNames.GET_DOCUMENT_INFO, () => SmpNodeInspector.getDocumentInfo()],
            [SmpCommandNames.GET_INSTANCE_OVERRIDES, (p) => this._getInstanceOverrides(params(p))],
            [SmpCommandNames.GET_LOCAL_COMPONENTS, (p) => SmpNodeInspector.getLocalComponents({commandId: params(p).commandId})],
            [SmpCommandNames.GET_NODE_INFO, (p) => SmpNodeInspector.getNodeInfo(this._requireNodeId(params(p)))],
            [SmpCommandNames.GET_NODES_INFO, (p) => SmpNodeInspector.getNodesInfo(this._requireNodeIds(params(p)))],
            [SmpCommandNames.GET_REACTIONS, (p) => SmpNodeInspector.getReactions(this._requireNodeIds(params(p)))],
            [SmpCommandNames.GET_SELECTION, () => SmpNodeInspector.getSelection()],
            [SmpCommandNames.GET_STYLES, () => SmpNodeInspector.getStyles()],
            [SmpCommandNames.MOVE_NODE, (p) => SmpNodeEditor.moveNode(params(p) as SmpPluginTypes.MoveNodeParams)],
            [SmpCommandNames.READ_MY_DESIGN, () => SmpNodeInspector.readMyDesign()],
            [SmpCommandNames.RENAME_NODE, (p) => SmpNodeEditor.renameNode(params(p) as SmpPluginTypes.RenameNodeParams)],
            [SmpCommandNames.RESIZE_NODE, (p) => SmpNodeEditor.resizeNode(params(p) as SmpPluginTypes.ResizeNodeParams)],
            [SmpCommandNames.SCAN_NODES_BY_TYPES, (p) => SmpNodeInspector.scanNodesByTypes({nodeId: params(p).nodeId ?? "", types: params(p).types ?? []})],
            [SmpCommandNames.SCAN_TEXT_NODES, (p) => SmpBatchOperations.scanTextNodes(params(p) as SmpPluginTypes.ScanTextNodesParams)],
            [SmpCommandNames.SET_ANNOTATION, (p) => SmpAnnotation.setAnnotation(params(p) as SmpPluginTypes.SetAnnotationParams)],
            [SmpCommandNames.SET_AXIS_ALIGN, (p) => SmpAutoLayout.setAxisAlign(params(p) as SmpPluginTypes.AxisAlignParams)],
            [SmpCommandNames.SET_CORNER_RADIUS, (p) => SmpNodeEditor.setCornerRadius(params(p) as SmpPluginTypes.CornerRadiusParams)],
            [SmpCommandNames.SET_DEFAULT_CONNECTOR, (p) => SmpConnector.setDefaultConnector(params(p) as SmpPluginTypes.DefaultConnectorParams)],
            [SmpCommandNames.SET_FILL_COLOR, (p) => SmpNodeEditor.setFillColor(params(p) as SmpPluginTypes.FillColorParams)],
            [SmpCommandNames.SET_FOCUS, (p) => SmpNodeEditor.setFocus({nodeId: params(p).nodeId ?? ""})],
            [SmpCommandNames.SET_IMAGE_FILL, (p) => SmpNodeEditor.setImageFill(params(p) as SmpPluginTypes.ImageFillParams)],
            [SmpCommandNames.SET_INSTANCE_OVERRIDES, (p) => this._setInstanceOverrides(params(p))],
            [SmpCommandNames.SET_INSTANCE_PROPERTIES, (p) => SmpNodeEditor.setInstanceProperties({
                instanceNodeId: params(p).instanceNodeId ?? "",
                properties: params(p).componentProperties ?? {},
                dryRun: params(p).dryRun
            })],
            [SmpCommandNames.SET_ITEM_SPACING, (p) => SmpAutoLayout.setItemSpacing(params(p) as SmpPluginTypes.ItemSpacingParams)],
            [SmpCommandNames.SET_LAYOUT_MODE, (p) => SmpAutoLayout.setLayoutMode(params(p) as SmpPluginTypes.LayoutModeParams)],
            [SmpCommandNames.SET_LAYOUT_SIZING, (p) => SmpAutoLayout.setLayoutSizing(params(p) as SmpPluginTypes.LayoutSizingParams)],
            [SmpCommandNames.SET_MULTIPLE_ANNOTATIONS, (p) => SmpBatchOperations.setMultipleAnnotations(params(p) as SmpPluginTypes.SetMultipleAnnotationsParams)],
            [SmpCommandNames.SET_MULTIPLE_TEXT_CONTENTS, (p) => SmpBatchOperations.setMultipleTextContents(params(p) as SmpPluginTypes.SetMultipleTextContentsParams)],
            [SmpCommandNames.SET_PADDING, (p) => SmpAutoLayout.setPadding(params(p) as SmpPluginTypes.PaddingParams)],
            [SmpCommandNames.SET_PARENT, (p) => SmpNodeEditor.setParent(params(p) as SmpPluginTypes.SetParentParams)],
            [SmpCommandNames.SET_SELECTIONS, (p) => SmpNodeEditor.setSelections({nodeIds: this._requireNodeIds(params(p))})],
            [SmpCommandNames.SET_STROKE_COLOR, (p) => SmpNodeEditor.setStrokeColor(params(p) as SmpPluginTypes.StrokeColorParams)],
            [SmpCommandNames.SET_TEXT_CONTENT, (p) => SmpNodeEditor.setTextContent({nodeId: params(p).nodeId ?? "", text: params(p).text as string})],
            [SmpCommandNames.SWAP_INSTANCE_COMPONENT, (p) => SmpNodeEditor.swapInstanceComponent(params(p) as SmpPluginTypes.SwapInstanceComponentParams)]
        ]);
    }

    private static async _handleCommand(command: string, params?: SmpPluginTypes.CommandParams): Promise<unknown> {
        const handler = this._getCommands().get(command as SmpCommandNames);
        invariant(handler, `Unknown command: ${command}`);
        return handler(params ?? {});
    }

    private static async _handleUiMessage(message: SmpPluginTypes.PluginUiMessage): Promise<void> {
        type SmpUiMessage = SmpPluginTypes.PluginUiMessage;
        const handlers = new Map<SmpUiMessage["type"], (value: SmpUiMessage) => Promise<void> | void>([
            ["close-plugin", () => figma.closePlugin()],
            ["execute-command", (value) =>
                this._handleExecuteCommand(value as Extract<SmpUiMessage, { type: "execute-command" }>)],
            ["notify", (value) => {
                figma.notify((value as Extract<SmpUiMessage, { type: "notify" }>).message);
            }],
            ["request-settings", async () => {
                await this._settingsReady;
                this._postSettings();
            }],
            ["update-settings", (value) =>
                this._updateSettings(value as Extract<SmpUiMessage, { type: "update-settings" }>)]
        ]);

        await handlers.get(message.type)?.(message);
    }

    private static async _handleExecuteCommand(message: Extract<SmpPluginTypes.PluginUiMessage, { type: "execute-command" }>): Promise<void> {
        try {
            invariant(SmpCommandAccess.isAllowed(message.command, message.accessRole), "This session is read-only");
            const result = await this._handleCommand(message.command, message.params);
            figma.ui.postMessage({type: "command-result", id: message.id, result});
        }
        catch (error) {
            figma.ui.postMessage({
                type: "command-error",
                id: message.id,
                error: SmpPluginUtils.toErrorMessage(error) || "Error executing command"
            });
        }
    }

    private static async _getInstanceOverrides(params: SmpPluginTypes.CommandParams): Promise<unknown> {
        const instanceNode = params.instanceNodeId
            ? await SmpNodeResolver.requireInstanceNode(params.instanceNodeId)
            : undefined;
        return SmpNodeInspector.getInstanceOverrides(instanceNode ?? null);
    }

    private static async _initializeSettings(): Promise<void> {
        try {
            const savedSettings = (await figma.clientStorage.getAsync("settings")) as
                | { serverPort?: number; soundsEnabled?: boolean }
                | undefined;
            if (savedSettings?.serverPort) {
                this._state.serverPort = savedSettings.serverPort;
            }
            if (typeof savedSettings?.soundsEnabled === "boolean") {
                this._state.soundsEnabled = savedSettings.soundsEnabled;
            }
        }
        catch (error) {
            console.error("Error loading settings:", error);
        }
    }

    private static _postSettings(): void {
        figma.ui.postMessage({
            type: "init-settings",
            settings: {
                serverPort: this._state.serverPort,
                soundsEnabled: this._state.soundsEnabled,
                documentId: this._state.documentId,
                documentName: this._state.documentName
            }
        });
    }

    private static _requireNodeId(params: SmpPluginTypes.CommandParams): string {
        invariant(params.nodeId, "Missing nodeId parameter");
        return params.nodeId;
    }

    private static _requireNodeIds(params: SmpPluginTypes.CommandParams): string[] {
        invariant(Array.isArray(params.nodeIds), "Missing or invalid nodeIds parameter");
        return params.nodeIds;
    }

    private static async _setInstanceOverrides(params: SmpPluginTypes.CommandParams): Promise<unknown> {
        invariant(Array.isArray(params.targetNodeIds), "targetNodeIds must be an array");
        const targetNodes = await SmpNodeEditor.getValidTargetInstances(params.targetNodeIds);
        if (!targetNodes.success) {
            figma.notify(targetNodes.message);
            return {success: !1, message: targetNodes.message};
        }

        invariant(params.sourceInstanceId, "Missing sourceInstanceId parameter");
        const sourceInstanceData = await SmpNodeEditor.getSourceInstanceData(params.sourceInstanceId);
        if (!sourceInstanceData.success) {
            figma.notify(sourceInstanceData.message ?? "");
            return {success: !1, message: sourceInstanceData.message ?? ""};
        }

        return SmpNodeEditor.setInstanceOverrides(targetNodes.targetInstances ?? [], sourceInstanceData);
    }

    private static async _updateSettings(message: Extract<SmpPluginTypes.PluginUiMessage, { type: "update-settings" }>): Promise<void> {
        if (message.serverPort) {
            this._state.serverPort = message.serverPort;
        }
        if (typeof message.soundsEnabled === "boolean") {
            this._state.soundsEnabled = message.soundsEnabled;
        }
        await figma.clientStorage.setAsync("settings", {
            serverPort: this._state.serverPort,
            soundsEnabled: this._state.soundsEnabled
        });
    }
}
