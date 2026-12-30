/// <reference types="@figma/plugin-typings" />

import {invariant} from "es-toolkit";
import {SmpNodeResolver} from "./smp-node-resolver.class";
import {SmpPluginUtils} from "./smp-plugin-utils.class";
import {SmpProgressReporter} from "./smp-progress-reporter.class";
import {SmpProgressStatuses} from "./smp-progress-statuses.enum";
import type {SmpPluginTypes} from "./smp-plugin-types.namespace";
//
import {SmpFigmaNodeSerializer} from "../shared/smp-figma-node-serializer.class";

type SmpRestNode = Record<string, unknown>;

export class SmpNodeInspector {
    // ───────────────────────────────
    // 🟩 PUBLIC STATIC METHODS
    // ───────────────────────────────
    static async getAnnotations(params?: SmpPluginTypes.GetAnnotationsParams): Promise<unknown> {
        const includeCategories = params?.includeCategories !== !1;
        const result = params?.nodeId
            ? await this._getNodeAnnotations(params.nodeId)
            : await this._getPageAnnotations();
        const baseResult = result as Record<string, unknown>;
        if (!includeCategories) {
            return baseResult;
        }

        const categories = await figma.annotations.getAnnotationCategoriesAsync();
        const categoriesMap = new Map(categories.map((category) => [category.id, {
            id: category.id,
            label: category.label,
            color: category.color,
            isPreset: category.isPreset
        }]));
        return {...baseResult, categories: [...categoriesMap.values()]};
    }

    static async getDocumentInfo(): Promise<unknown> {
        await figma.currentPage.loadAsync();
        const page = figma.currentPage;
        const pageInfo = {id: page.id, name: page.name, childCount: page.children.length};
        return {
            name: page.name,
            id: page.id,
            type: page.type,
            children: page.children.map((node) => ({id: node.id, name: node.name, type: node.type})),
            currentPage: pageInfo,
            pages: [pageInfo]
        };
    }

    static async getInstanceOverrides(
        instanceNode?: InstanceNode | null
    ): Promise<Record<string, unknown>> {
        const sourceInstance = instanceNode ?? (await this._getSelectedInstance());
        if ("success" in sourceInstance) {
            return sourceInstance;
        }

        try {
            const overrides = sourceInstance.overrides ?? [];
            const mainComponent = await sourceInstance.getMainComponentAsync();
            invariant(mainComponent, "Failed to get main component");
            const message = `Got component information from "${sourceInstance.name}" for overrides.length: ${overrides.length}`;
            figma.notify(`Got component information from "${sourceInstance.name}"`);
            return {
                success: !0,
                message,
                sourceInstanceId: sourceInstance.id,
                mainComponentId: mainComponent.id,
                overridesCount: overrides.length
            };
        }
        catch (error) {
            const message = `Error: ${SmpPluginUtils.toErrorMessage(error)}`;
            figma.notify(message);
            return {success: !1, message};
        }
    }

    static async findComponent(
        params?: SmpPluginTypes.FindComponentParams
    ): Promise<{ query: string; totalMatches: number; components: SmpPluginTypes.FindComponentEntry[] }> {
        const query = (params?.query ?? "").trim().toLowerCase();
        const limit = Math.max(1, params?.limit ?? 50);
        const nameMatches: SmpPluginTypes.FindComponentEntry[] = [];
        const descriptionMatches: SmpPluginTypes.FindComponentEntry[] = [];

        for (const page of figma.root.children) {
            await page.loadAsync();
            const candidates = page.findAllWithCriteria({types: ["COMPONENT_SET", "COMPONENT"]});
            for (const node of candidates) {
                const matchesName = !query || node.name.toLowerCase().includes(query);
                const matchesDescription = query && (node.description ?? "").toLowerCase().includes(query);
                if (!matchesName && !matchesDescription) {
                    continue;
                }
                const entry = this._toFindComponentEntry(node, page.name);
                (matchesName ? nameMatches : descriptionMatches).push(entry);
            }
        }

        const matches = [...nameMatches, ...descriptionMatches];

        return {
            query: params?.query ?? "",
            totalMatches: matches.length,
            components: matches.slice(0, limit)
        };
    }

    static async getLocalComponents(
        params?: SmpPluginTypes.LocalComponentsParams
    ): Promise<{ count: number; components: Array<{ id: string; name: string; key: string | null }> }> {
        const commandId = params?.commandId ?? SmpProgressReporter.generateCommandId();
        const pages = figma.root.children;
        await SmpProgressReporter.report(commandId, "get_local_components", SmpProgressStatuses.STARTED, 0, pages.length, 0, `Starting component scan across ${pages.length} pages...`, null);

        const components: Array<{ id: string; name: string; key: string | null }> = [];
        for (let index = 0; index < pages.length; index++) {
            const page = pages[index];
            await page.loadAsync();
            const pageComponents = page.findAllWithCriteria({types: ["COMPONENT"]});
            pageComponents.forEach((component) => {
                components.push({
                    id: component.id,
                    name: component.name,
                    key: "key" in component ? String(component.key) : null
                });
            });
            const progress = Math.round(((index + 1) / pages.length) * 100);
            await SmpProgressReporter.report(commandId, "get_local_components", SmpProgressStatuses.IN_PROGRESS, progress, pages.length, index + 1, `Scanned ${page.name}: ${pageComponents.length} components (total so far: ${components.length})`, null);
        }

        await SmpProgressReporter.report(commandId, "get_local_components", SmpProgressStatuses.COMPLETED, 100, pages.length, pages.length, `Found ${components.length} components across ${pages.length} pages`, null);

        return {count: components.length, components};
    }

    static async getNodeInfo(nodeId: string): Promise<SmpRestNode | null> {
        const node = await SmpNodeResolver.requireNode(nodeId);
        const response = await node.exportAsync({format: "JSON_REST_V1"}) as unknown as { document: SmpRestNode };
        return SmpFigmaNodeSerializer.filterFigmaNode(response.document as SmpRestNode);
    }

    static async getNodesInfo(nodeIds: string[]): Promise<Array<{ nodeId: string; document: SmpRestNode | null }>> {
        try {
            const nodes = await Promise.all(nodeIds.map((id) => figma.getNodeByIdAsync(id)));
            const validNodes = nodes.filter((node): node is BaseNode => node !== null);
            return await Promise.all(validNodes.map(async (node) => {
                const response = await (node as SceneNode).exportAsync({format: "JSON_REST_V1"}) as unknown as { document: SmpRestNode };
                return {
                    nodeId: node.id,
                    document: SmpFigmaNodeSerializer.filterFigmaNode(response.document as SmpRestNode)
                };
            }));
        }
        catch (error) {
            throw new Error(`Error getting nodes info: ${SmpPluginUtils.toErrorMessage(error)}`);
        }
    }

    static async getReactions(nodeIds: string[]): Promise<unknown> {
        const commandId = SmpProgressReporter.generateCommandId();
        await SmpProgressReporter.report(commandId, "get_reactions", SmpProgressStatuses.STARTED, 0, nodeIds.length, 0, `Starting deep search for reactions in ${nodeIds.length} nodes and their children`);

        const allResults: Array<Record<string, unknown>> = [];
        let processedCount = 0;
        for (const nodeId of nodeIds) {
            const node = await figma.getNodeByIdAsync(nodeId);
            if (!node) {
                processedCount++;
                await SmpProgressReporter.report(commandId, "get_reactions", SmpProgressStatuses.IN_PROGRESS, processedCount / nodeIds.length, nodeIds.length, processedCount, `Node not found: ${nodeId}`);
                continue;
            }
            const nodeResults = await this._findNodesWithReactions(node, new Set<string>());
            allResults.push(...nodeResults);
            processedCount++;
            await SmpProgressReporter.report(commandId, "get_reactions", SmpProgressStatuses.IN_PROGRESS, processedCount / nodeIds.length, nodeIds.length, processedCount, `Processed node ${processedCount}/${nodeIds.length}, found ${nodeResults.length} nodes with reactions`);
        }

        await SmpProgressReporter.report(commandId, "get_reactions", SmpProgressStatuses.COMPLETED, 1, nodeIds.length, nodeIds.length, `Completed deep search: found ${allResults.length} nodes with reactions.`);
        return {nodesCount: nodeIds.length, nodesWithReactions: allResults.length, nodes: allResults};
    }

    static async getSelection(): Promise<unknown> {
        return {
            selectionCount: figma.currentPage.selection.length,
            selection: figma.currentPage.selection.map((node) => {
                return {
                    id: node.id,
                    name: node.name,
                    type: node.type,
                    visible: node.visible
                };
            })
        };
    }

    static async getStyles(): Promise<unknown> {
        const [colors, texts, effects, grids] = await Promise.all([
            figma.getLocalPaintStylesAsync(),
            figma.getLocalTextStylesAsync(),
            figma.getLocalEffectStylesAsync(),
            figma.getLocalGridStylesAsync()
        ]);

        return {
            colors: colors.map((style) => ({id: style.id, name: style.name, key: style.key, paint: style.paints[0]})),
            texts: texts.map((style) => ({id: style.id, name: style.name, key: style.key, fontSize: style.fontSize, fontName: style.fontName})),
            effects: effects.map((style) => ({id: style.id, name: style.name, key: style.key})),
            grids: grids.map((style) => ({id: style.id, name: style.name, key: style.key}))
        };
    }

    static async readMyDesign(): Promise<Array<{ nodeId: string; document: SmpRestNode | null }>> {
        try {
            const nodes = await Promise.all(figma.currentPage.selection.map((node) => figma.getNodeByIdAsync(node.id)));
            const validNodes = nodes.filter((node): node is SceneNode => node !== null);
            return await Promise.all(validNodes.map(async (node) => {
                const response = await node.exportAsync({format: "JSON_REST_V1"}) as unknown as { document: SmpRestNode };
                return {
                    nodeId: node.id,
                    document: SmpFigmaNodeSerializer.filterFigmaNode(response.document as SmpRestNode)
                };
            }));
        }
        catch (error) {
            throw new Error(`Error getting nodes info: ${SmpPluginUtils.toErrorMessage(error)}`);
        }
    }

    static async scanNodesByTypes(params?: SmpPluginTypes.ScanNodesByTypesParams): Promise<unknown> {
        const nodeId = params?.nodeId ?? "";
        const types = params?.types ?? [];
        invariant(types.length > 0, "No types specified to search for");
        const node = await SmpNodeResolver.requireNode(nodeId);
        const commandId = SmpProgressReporter.generateCommandId();
        await SmpProgressReporter.report(commandId, "scan_nodes_by_types", SmpProgressStatuses.STARTED, 0, 1, 0, `Starting scan of node "${node.name || nodeId}" for types: ${types.join(", ")}`, null);

        const matchingNodes: Array<Record<string, unknown>> = [];
        await this._findNodesByTypes(node, types, matchingNodes);
        await SmpProgressReporter.report(commandId, "scan_nodes_by_types", SmpProgressStatuses.COMPLETED, 100, matchingNodes.length, matchingNodes.length, `Scan complete. Found ${matchingNodes.length} matching nodes.`, {matchingNodes});
        return {
            success: !0,
            message: `Found ${matchingNodes.length} matching nodes.`,
            count: matchingNodes.length,
            matchingNodes,
            searchedTypes: types
        };
    }

    // ───────────────────────────────
    // 🟥 PRIVATE STATIC METHODS
    // ───────────────────────────────
    private static _extractPropertyDefinitions(node: ComponentNode | ComponentSetNode): Record<string, SmpPluginTypes.ComponentPropertySummary> {
        if (node.type === "COMPONENT" && node.parent?.type === "COMPONENT_SET") {
            return {};
        }
        const definitions: Record<string, SmpPluginTypes.ComponentPropertySummary> = {};
        const rawDefinitions = node.componentPropertyDefinitions ?? {};
        for (const [key, def] of Object.entries(rawDefinitions)) {
            definitions[key] = {
                type: def.type,
                defaultValue: def.defaultValue,
                ...(def.variantOptions ? {variantOptions: [...def.variantOptions]} : {})
            };
        }
        return definitions;
    }

    private static _toFindComponentEntry(node: ComponentNode | ComponentSetNode, pageName: string): SmpPluginTypes.FindComponentEntry {
        const base: SmpPluginTypes.FindComponentEntry = {
            id: node.id,
            name: node.name,
            description: node.description ?? "",
            type: node.type,
            key: "key" in node ? String(node.key) : null,
            pageName,
            propertyDefinitions: this._extractPropertyDefinitions(node)
        };
        if (node.type === "COMPONENT_SET") {
            base.variants = node.children
                .filter((child): child is ComponentNode => child.type === "COMPONENT")
                .map((child) => ({
                    id: child.id,
                    name: child.name,
                    key: "key" in child ? String(child.key) : null
                }));
        }
        return base;
    }

    private static async _collectNodeAnnotations(node: BaseNode, output: Array<{ nodeId: string; annotation: Annotation }>): Promise<void> {
        const annotatable = node as SceneNode & { annotations?: Annotation[]; children?: readonly SceneNode[] };
        if ("annotations" in annotatable && Array.isArray(annotatable.annotations) && annotatable.annotations.length > 0) {
            annotatable.annotations.forEach((annotation) => {
                output.push({nodeId: annotatable.id, annotation});
            });
        }
        const children = "children" in annotatable ? annotatable.children : undefined;
        if (!children) {
            return;
        }
        for (const child of children) {
            await this._collectNodeAnnotations(child, output);
        }
    }

    private static async _findNodesByTypes(node: SceneNode, types: string[], matchingNodes: Array<Record<string, unknown>>): Promise<void> {
        if (node.visible === !1) {
            return;
        }
        if (types.includes(node.type)) {
            matchingNodes.push({
                id: node.id,
                name: node.name || `Unnamed ${node.type}`,
                type: node.type,
                bbox: {
                    x: "x" in node && typeof node.x === "number" ? node.x : 0,
                    y: "y" in node && typeof node.y === "number" ? node.y : 0,
                    width: "width" in node && typeof node.width === "number" ? node.width : 0,
                    height: "height" in node && typeof node.height === "number" ? node.height : 0
                }
            });
        }
        if (!("children" in node)) {
            return;
        }
        for (const child of node.children) {
            await this._findNodesByTypes(child, types, matchingNodes);
        }
    }

    private static async _findNodesWithReactions(node: BaseNode, processedNodes: Set<string>, depth = 0): Promise<Array<Record<string, unknown>>> {
        if (processedNodes.has(node.id)) {

            return [];
        }
        processedNodes.add(node.id);
        const results: Array<Record<string, unknown>> = [];
        const sceneNode = node as SceneNode & { reactions?: readonly Reaction[]; children?: readonly SceneNode[] };
        const reactions = Array.isArray(sceneNode.reactions) ? sceneNode.reactions : [];
        const filteredReactions = reactions.filter((reaction) => !this._isChangeToReaction(reaction));
        if (filteredReactions.length > 0) {
            results.push({
                id: sceneNode.id,
                name: sceneNode.name,
                type: sceneNode.type,
                depth,
                hasReactions: !0,
                reactions: filteredReactions,
                path: SmpPluginUtils.getNodePath(sceneNode)
            });
            await this._highlightNodeWithAnimation(sceneNode);
        }

        const children = "children" in sceneNode ? sceneNode.children : undefined;
        if (!children) {

            return results;
        }
        for (const child of children) {
            const childResults = await this._findNodesWithReactions(child, processedNodes, depth + 1);
            results.push(...childResults);
        }

        return results;
    }

    private static async _getNodeAnnotations(nodeId: string): Promise<unknown> {
        const node = await SmpNodeResolver.requireAnnotatableNode(nodeId);
        const mergedAnnotations: Array<{ nodeId: string; annotation: Annotation }> = [];
        await this._collectNodeAnnotations(node, mergedAnnotations);
        return {nodeId: node.id, name: node.name, annotations: mergedAnnotations};
    }

    private static async _getPageAnnotations(): Promise<unknown> {
        const annotatedNodes: Array<{ nodeId: string; name: string; annotations: readonly Annotation[] }> = [];
        const walk = async (node: BaseNode): Promise<void> => {
            const annotatable = node as SceneNode & { annotations?: readonly Annotation[]; children?: readonly SceneNode[] };
            if ("annotations" in annotatable && annotatable.annotations && annotatable.annotations.length > 0) {
                annotatedNodes.push({nodeId: annotatable.id, name: annotatable.name, annotations: annotatable.annotations});
            }
            const children = "children" in annotatable ? annotatable.children : undefined;
            if (!children) {

                return;
            }
            for (const child of children) {
                await walk(child);
            }
        };
        await walk(figma.currentPage);
        return {annotatedNodes};
    }

    private static async _getSelectedInstance(): Promise<InstanceNode | { success: false; message: string }> {
        const selection = figma.currentPage.selection;
        if (selection.length === 0) {
            figma.notify("Please select at least one instance");
            return {success: false as const, message: "No nodes selected"};
        }
        const instance = selection.find((node): node is InstanceNode => node.type === "INSTANCE");
        if (!instance) {
            figma.notify("Please select at least one component instance");
            return {success: false as const, message: "No instances found in selection"};
        }
        return instance;
    }

    private static async _highlightNodeWithAnimation(node: SceneNode): Promise<void> {
        const strokedNode = node as SceneNode & { strokes?: readonly Paint[]; strokeWeight?: number };
        if (!("strokes" in strokedNode) || !("strokeWeight" in strokedNode)) {

            return;
        }
        const originalStrokeWeight = strokedNode.strokeWeight;
        const originalStrokes = strokedNode.strokes ? [...strokedNode.strokes] : [];
        try {
            strokedNode.strokeWeight = 4;
            strokedNode.strokes = [{type: "SOLID", color: {r: 1, g: 0.5, b: 0}, opacity: 0.8}];
            setTimeout(() => {
                try {
                    strokedNode.strokeWeight = originalStrokeWeight;
                    strokedNode.strokes = originalStrokes;
                }
                catch (restoreError) {
                    console.error(`Error restoring node stroke: ${SmpPluginUtils.toErrorMessage(restoreError)}`);
                }
            }, 1500);
        }
        catch (highlightError) {
            console.error(`Error highlighting node: ${SmpPluginUtils.toErrorMessage(highlightError)}`);
        }
    }

    private static _isChangeToReaction(reaction: Reaction): boolean {
        const action = (reaction as unknown as { action?: { navigation?: string }; actions?: Array<{ navigation?: string }> }).action;
        if (action?.navigation === "CHANGE_TO") {

            return !0;
        }
        const actions = (reaction as unknown as { actions?: Array<{ navigation?: string }> }).actions;
        if (!Array.isArray(actions)) {

            return !1;
        }

        return actions.some((entry) => entry.navigation === "CHANGE_TO");
    }
}
