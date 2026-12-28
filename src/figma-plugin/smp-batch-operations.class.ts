/// <reference types="@figma/plugin-typings" />

import {chunk, delay, invariant} from "es-toolkit";
import {SmpCommandNames} from "./smp-command-names.enum";
import {SMP_BATCH_CHUNK_SIZE, SMP_HIGHLIGHT_FILL} from "./smp-figma-plugin.const";
import {SmpNodeResolver} from "./smp-node-resolver.class";
import type {SmpPluginTypes} from "./smp-plugin-types.namespace";
import {SmpPluginUtils} from "./smp-plugin-utils.class";
import {SmpProgressReporter} from "./smp-progress-reporter.class";
import {SmpProgressStatuses} from "./smp-progress-statuses.enum";
import {SmpSetCharacters} from "./smp-set-characters.class";

type SmpErrorResult = { success: false; error: string };
type SmpNodeId = { nodeId: string; }

type SmpDeleteNodeResult =
    | { success: true; nodeId: string; nodeInfo: { id: string; name: string; type: string }; }
    | SmpErrorResult & SmpNodeId;

type SmpTextReplacementResult =
    | { success: true; nodeId: string; originalText: string; translatedText: string; }
    | SmpErrorResult & SmpNodeId;

type SmpAnnotationBatchItem =
    | { success: true; nodeId: string }
    | SmpErrorResult & SmpNodeId;

type SmpSetAnnotationOutcome =
    | { success: true; nodeId: string; name: string; annotations: ReadonlyArray<Annotation>; }
    | SmpErrorResult;

interface SmpAnnotationDraft {
    labelMarkdown: string;
    categoryId?: string;
    properties?: AnnotationProperty[];
}

interface SmpBatchCounters {
    successCount: number;
    failureCount: number;
}

interface SmpBatchRunContext<TResult> {
    command: SmpCommandNames;
    commandId: string;
    totalItems: number;
    totalChunks: number;
    counters: SmpBatchCounters;
    results: TResult[];
}

interface SmpBatchRunOptions<TItem, TResult extends { success: boolean }> {
    command: SmpCommandNames;
    commandId: string;
    items: TItem[];
    totalKey: "totalNodes" | "totalReplacements";
    startedMessage: string;
    startedPayload: SmpPluginTypes.ProgressPayload;
    planMessage: (totalItems: number, totalChunks: number) => string;
    startChunkMessage: (currentChunk: number, totalChunks: number) => string;
    completedMessage: (counters: SmpBatchCounters) => string;
    completedSummary: (
        counters: SmpBatchCounters,
        totalChunks: number,
        results: TResult[]
    ) => SmpPluginTypes.ProgressPayload;
    processItem: (item: TItem) => Promise<TResult>;
}

interface SmpScannedNodeEntry {
    node: BaseNode;
    parentPath: string[];
    depth: number;
}

interface SmpScanRunContext {
    commandId: string;
    totalNodes: number;
    totalChunks: number;
    processedNodes: number;
    chunksProcessed: number;
    textNodes: SmpPluginTypes.SafeTextNode[];
}

interface SmpAnnotationInput {
    nodeId?: string;
    labelMarkdown?: string;
    categoryId?: string;
    properties?: AnnotationProperty[];
}

export class SmpBatchOperations {
    // ───────────────────────────────
    // 🟩 PUBLIC STATIC METHODS
    // ───────────────────────────────

    static async deleteMultipleNodes(params?: { nodeIds?: string[]; commandId?: string; }) {
        const nodeIds = params?.nodeIds;
        const commandId = params?.commandId ?? SmpPluginUtils.generateCommandId();
        if (!Array.isArray(nodeIds) || nodeIds.length === 0) {
            const message = "Missing or invalid nodeIds parameter";
            await this._reportBatchError(SmpCommandNames.DELETE_MULTIPLE_NODES, commandId, message);
            throw new Error(message);
        }

        const summary = await this._runChunkedBatch({
            command: SmpCommandNames.DELETE_MULTIPLE_NODES, commandId, items: nodeIds,
            totalKey: "totalNodes", startedMessage: `Starting deletion of ${nodeIds.length} nodes`,
            startedPayload: {totalNodes: nodeIds.length},
            planMessage: (total, totalChunks) =>
                `Preparing to delete ${total} nodes using ${totalChunks} chunks`,
            startChunkMessage: (current, total) => `Processing deletion chunk ${current}/${total}`,
            completedMessage: (counters) =>
                `Node deletion complete: ${counters.successCount} successful, ${counters.failureCount} failed`,
            completedSummary: (counters, completedInChunks, results) => ({
                totalNodes: nodeIds.length, nodesDeleted: counters.successCount,
                nodesFailed: counters.failureCount, completedInChunks, results
            }),
            processItem: (nodeId) => this._deleteSingleNode(nodeId)
        });

        return {
            success: summary.counters.successCount > 0, totalNodes: nodeIds.length,
            nodesDeleted: summary.counters.successCount, nodesFailed: summary.counters.failureCount,
            results: summary.results, completedInChunks: summary.completedInChunks, commandId
        };
    }

    static async scanTextNodes(params?: SmpPluginTypes.ScanTextNodesParams) {
        const nodeId = params?.nodeId ?? "";
        const commandId = params?.commandId ?? SmpPluginUtils.generateCommandId();
        const useChunking = params?.useChunking ?? !0;
        const chunkSize = params?.chunkSize ?? 10;
        console.log(`Starting to scan text nodes from node ID: ${nodeId}`);

        const node = await figma.getNodeByIdAsync(nodeId);
        if (!node) {
            const message = `Node with ID ${nodeId} not found`;
            await this._reportBatchError(
                SmpCommandNames.SCAN_TEXT_NODES, commandId, message, `Node not found: ${nodeId}`
            );
            throw new Error(message);
        }

        const strategies = new Map<boolean, () => Promise<unknown>>([
            [!0, () => this._scanTextNodesChunked(node, nodeId, chunkSize, commandId)],
            [!1, () => this._scanTextNodesPlain(node, nodeId, commandId)]
        ]);
        const runStrategy = strategies.get(useChunking);
        invariant(runStrategy, "Unsupported scan mode");
        return runStrategy();
    }

    static async setMultipleAnnotations(params?: SmpPluginTypes.SetMultipleAnnotationsParams) {
        const annotations = params?.annotations;
        if (!annotations || !Array.isArray(annotations) || annotations.length === 0) {
            return {success: !1, error: "No annotations provided"};
        }

        // Apply annotations sequentially to avoid conflicting writes on shared nodes.
        const results: SmpAnnotationBatchItem[] = [];
        for (const annotation of annotations) {
            results.push(await this._applyAnnotationEntry(annotation));
        }

        const successCount = results.filter((result) => result.success).length;
        const failureCount = results.length - successCount;
        return {
            success: successCount > 0, annotationsApplied: successCount,
            annotationsFailed: failureCount, totalAnnotations: annotations.length, results
        };
    }

    static async setMultipleTextContents(params?: SmpPluginTypes.SetMultipleTextContentsParams) {
        const nodeId = params?.nodeId;
        const text = params?.text;
        const commandId = params?.commandId || SmpPluginUtils.generateCommandId();
        if (!nodeId || !text || !Array.isArray(text)) {
            const message = "Missing required parameters: nodeId and text array";
            await this._reportBatchError(SmpCommandNames.SET_MULTIPLE_TEXT_CONTENTS, commandId, message);
            throw new Error(message);
        }

        const summary = await this._runChunkedBatch({
            command: SmpCommandNames.SET_MULTIPLE_TEXT_CONTENTS, commandId, items: text,
            totalKey: "totalReplacements",
            startedMessage: `Starting text replacement for ${text.length} nodes`,
            startedPayload: {totalReplacements: text.length},
            planMessage: (total, totalChunks) =>
                `Preparing to replace text in ${total} nodes using ${totalChunks} chunks`,
            startChunkMessage: (current, total) =>
                `Processing text replacements chunk ${current}/${total}`,
            completedMessage: (counters) =>
                `Text replacement complete: ${counters.successCount} successful, ${counters.failureCount} failed`,
            completedSummary: (counters, completedInChunks, results) => ({
                totalReplacements: text.length, replacementsApplied: counters.successCount,
                replacementsFailed: counters.failureCount, completedInChunks, results
            }),
            processItem: (entry) => this._replaceTextEntry(entry)
        });

        return {
            success: summary.counters.successCount > 0, nodeId,
            replacementsApplied: summary.counters.successCount,
            replacementsFailed: summary.counters.failureCount, totalReplacements: text.length,
            results: summary.results, completedInChunks: summary.completedInChunks, commandId
        };
    }

    // ───────────────────────────────
    // 🟥 PRIVATE STATIC METHODS
    // ───────────────────────────────

    private static _accumulateResults<T extends { success: boolean }>(chunkResults: T[], results: T[], counters: SmpBatchCounters): void {
        chunkResults.forEach((result) => {
            if (result.success) {
                counters.successCount += 1;
            }
            else {
                counters.failureCount += 1;
            }
        });
        results.push(...chunkResults);
    }

    private static async _applyAnnotationEntry(
        entry: SmpPluginTypes.AnnotationEntry
    ): Promise<SmpAnnotationBatchItem> {
        try {
            const result = await this._setAnnotation(entry);
            if ("error" in result) {
                return {success: !1, nodeId: entry.nodeId, error: result.error};
            }
            return {success: !0, nodeId: entry.nodeId};
        }
        catch (error) {
            return {success: !1, nodeId: entry.nodeId, error: SmpPluginUtils.toErrorMessage(error)};
        }
    }

    private static _buildSafeTextNode(node: TextNode, nodePath: string[], depth: number): SmpPluginTypes.SafeTextNode {
        let fontFamily = "";
        let fontStyle = "";
        if (node.fontName && typeof node.fontName === "object") {
            fontFamily = node.fontName.family;
            fontStyle = node.fontName.style;
        }
        return {
            id: node.id, name: node.name || "Text", type: node.type,
            characters: node.characters, fontSize: this._numberOrZero(node.fontSize),
            fontFamily, fontStyle, x: this._numberOrZero(node.x), y: this._numberOrZero(node.y),
            width: this._numberOrZero(node.width), height: this._numberOrZero(node.height),
            path: nodePath.join(" > "), depth
        };
    }

    private static async _collectNodesToProcess(node: BaseNode, parentPath: string[], depth: number, nodesToProcess: SmpScannedNodeEntry[]): Promise<void> {
        if ("visible" in node && !node.visible) {
            return;
        }
        const nodePath = [...parentPath, node.name || `Unnamed ${node.type}`];
        nodesToProcess.push({node, parentPath: nodePath, depth});

        if ("children" in node) {
            for (const child of node.children) {
                await this._collectNodesToProcess(child, nodePath, depth + 1, nodesToProcess);
            }
        }
    }

    private static async _deleteSingleNode(nodeId: string): Promise<SmpDeleteNodeResult> {
        try {
            const node = await figma.getNodeByIdAsync(nodeId);
            if (!node) {
                return {success: !1, nodeId, error: `Node not found: ${nodeId}`};
            }
            const nodeInfo = {id: node.id, name: node.name, type: node.type};
            node.remove();
            return {success: !0, nodeId, nodeInfo};
        }
        catch (error) {
            return {success: !1, nodeId, error: SmpPluginUtils.toErrorMessage(error)};
        }
    }

    private static async _findTextNodes(node: BaseNode, parentPath: string[], depth: number, textNodes: SmpPluginTypes.SafeTextNode[]): Promise<void> {
        if ("visible" in node && node.visible === false) {
            return;
        }
        const nodePath = [...parentPath, node.name || `Unnamed ${node.type}`];

        if (node.type === "TEXT") {
            try {
                const safeNode = this._buildSafeTextNode(node, nodePath, depth);
                textNodes.push(safeNode);
            }
            catch (error) {
                console.error("Error processing text node:", error);
            }
        }

        if ("children" in node) {
            for (const child of node.children) {
                await this._findTextNodes(child, nodePath, depth + 1, textNodes);
            }
        }
    }

    private static async _gatherChunkTextNodes(chunkNodes: SmpScannedNodeEntry[]): Promise<SmpPluginTypes.SafeTextNode[]> {
        const chunkTextNodes: SmpPluginTypes.SafeTextNode[] = [];
        for (const entry of chunkNodes) {
            const {node, parentPath, depth} = entry;
            if (node.type === "TEXT") {
                const info = await this._processTextNode(node, parentPath, depth);
                if (info) {
                    chunkTextNodes.push(info);
                }
            }
            // Yield briefly between nodes so the plugin UI stays responsive.
            await delay(5);
        }
        return chunkTextNodes;
    }

    private static async _highlightTemporarily(node: TextNode, ms: number): Promise<void> {
        let originalFills: Paint[] | undefined;
        try {
            originalFills = JSON.parse(JSON.stringify(node.fills)) as Paint[];
            node.fills = [{...SMP_HIGHLIGHT_FILL}];
        }
        catch (error) {
            console.error("Error highlighting text node:", error);
            return;
        }

        await delay(ms);
        try {
            node.fills = originalFills;
        }
        catch (error) {
            console.error("Error resetting fills:", error);
        }
    }

    private static _highlightTextNode(node: TextNode): Paint[] | undefined {
        try {
            const originalFills = JSON.parse(JSON.stringify(node.fills)) as Paint[];
            node.fills = [{...SMP_HIGHLIGHT_FILL}];
            return originalFills;
        }
        catch (error) {
            console.error(`Error highlighting text node: ${SmpPluginUtils.toErrorMessage(error)}`);
            return undefined;
        }
    }

    private static _numberOrZero(value: unknown): number {
        return typeof value === "number" ? value : 0;
    }

    private static async _prepareScanChunks(
        node: BaseNode,
        nodeId: string,
        chunkSize: number,
        commandId: string
    ): Promise<{ chunks: SmpScannedNodeEntry[][]; totalNodes: number }> {
        await SmpProgressReporter.report(
            commandId, SmpCommandNames.SCAN_TEXT_NODES, SmpProgressStatuses.STARTED,
            0, 0, 0, `Starting chunked scan of node "${node.name || nodeId}"`, {chunkSize}
        );
        const nodesToProcess: SmpScannedNodeEntry[] = [];
        await this._collectNodesToProcess(node, [], 0, nodesToProcess);
        const chunks = chunk(nodesToProcess, chunkSize);
        const totalNodes = nodesToProcess.length;
        await SmpProgressReporter.report(
            commandId, SmpCommandNames.SCAN_TEXT_NODES, SmpProgressStatuses.IN_PROGRESS,
            5, totalNodes, 0,
            `Found ${totalNodes} nodes to scan. Will process in ${chunks.length} chunks.`,
            {totalNodes, totalChunks: chunks.length, chunkSize}
        );
        return {chunks, totalNodes};
    }

    private static async _processScanChunk(context: SmpScanRunContext, chunkNodes: SmpScannedNodeEntry[], chunkIndex: number): Promise<void> {
        const {commandId, totalNodes, totalChunks, textNodes} = context;
        const progressBefore = Math.round(5 + (context.chunksProcessed / totalChunks) * 90);
        await SmpProgressReporter.report(
            commandId, SmpCommandNames.SCAN_TEXT_NODES, SmpProgressStatuses.IN_PROGRESS,
            progressBefore, totalNodes, context.processedNodes,
            `Processing chunk ${chunkIndex + 1}/${totalChunks}`,
            {currentChunk: chunkIndex + 1, totalChunks, textNodesFound: textNodes.length}
        );

        const chunkTextNodes = await this._gatherChunkTextNodes(chunkNodes);
        textNodes.push(...chunkTextNodes);
        context.processedNodes += chunkNodes.length;
        context.chunksProcessed += 1;
        await this._reportScanChunkDone(context, chunkTextNodes);

        if (chunkIndex < totalChunks - 1) {
            await delay(50);
        }
    }

    private static async _processTextNode(node: TextNode, parentPath: string[], depth: number): Promise<SmpPluginTypes.SafeTextNode | null> {
        try {
            return this._buildSafeTextNode(node, parentPath, depth);
        }
        catch (error) {
            console.error("Error processing text node:", error);
            return null;
        }
    }

    private static async _replaceTextEntry(replacement: SmpPluginTypes.TextReplacement): Promise<SmpTextReplacementResult> {
        const nodeId = replacement?.nodeId;
        const text: unknown = replacement?.text;
        if (!nodeId || text === undefined) {
            return {
                success: !1, nodeId: nodeId || "unknown",
                error: "Missing nodeId or text in replacement entry"
            };
        }

        try {
            const node = await figma.getNodeByIdAsync(nodeId);
            if (!node) {
                return {success: !1, nodeId, error: `Node not found: ${nodeId}`};
            }
            if (node.type !== "TEXT") {
                return {
                    success: !1, nodeId,
                    error: `Node is not a text node: ${nodeId} (type: ${node.type})`
                };
            }
            return await this._replaceTextOnNode(node, nodeId, text as string);
        }
        catch (error) {
            return {
                success: !1, nodeId,
                error: `Error applying replacement: ${SmpPluginUtils.toErrorMessage(error)}`
            };
        }
    }

    private static async _replaceTextOnNode(textNode: TextNode, nodeId: string, text: string): Promise<SmpTextReplacementResult> {
        const originalText = textNode.characters;
        await this._setNodeTextContent(nodeId, text);
        return {success: !0, nodeId, originalText, translatedText: text};
    }

    private static async _reportBatchError(command: SmpCommandNames, commandId: string, message: string,
                                           detail = message
    ): Promise<void> {
        await SmpProgressReporter.report(
            commandId, command, SmpProgressStatuses.ERROR, 0, 0, 0, message, {error: detail}
        );
    }

    private static async _reportScanChunkDone(
        context: SmpScanRunContext,
        chunkTextNodes: SmpPluginTypes.SafeTextNode[]
    ): Promise<void> {
        const {commandId, totalNodes, totalChunks, processedNodes, textNodes} = context;
        const {chunksProcessed} = context;
        await SmpProgressReporter.report(
            commandId, SmpCommandNames.SCAN_TEXT_NODES, SmpProgressStatuses.IN_PROGRESS,
            Math.round(5 + (chunksProcessed / totalChunks) * 90), totalNodes, processedNodes,
            `Processed chunk ${chunksProcessed}/${totalChunks}. Found ${textNodes.length} text nodes so far.`,
            {
                currentChunk: chunksProcessed, totalChunks, processedNodes,
                textNodesFound: textNodes.length, chunkResult: chunkTextNodes
            }
        );
    }

    private static async _reportScanCompleted(context: SmpScanRunContext): Promise<void> {
        const {commandId, totalNodes, processedNodes, textNodes, chunksProcessed} = context;
        await SmpProgressReporter.report(
            commandId, SmpCommandNames.SCAN_TEXT_NODES, SmpProgressStatuses.COMPLETED,
            100, totalNodes, processedNodes, `Scan complete. Found ${textNodes.length} text nodes.`,
            {textNodes, processedNodes, chunks: chunksProcessed}
        );
    }

    private static async _restoreFills(node: TextNode, originalFills?: Paint[]): Promise<void> {
        if (!originalFills) {
            return;
        }
        try {
            await delay(500);
            node.fills = originalFills;
        }
        catch (error) {
            console.error(`Error restoring fills: ${SmpPluginUtils.toErrorMessage(error)}`);
        }
    }

    private static async _runBatchChunk<TItem, TResult extends { success: boolean }>(
        context: SmpBatchRunContext<TResult>,
        batchItems: TItem[],
        chunkIndex: number,
        options: SmpBatchRunOptions<TItem, TResult>
    ): Promise<void> {
        const {command, commandId, totalItems, totalChunks, counters, results} = context;
        const currentChunk = chunkIndex + 1;
        await SmpProgressReporter.report(
            commandId, command, SmpProgressStatuses.IN_PROGRESS,
            Math.round(5 + (chunkIndex / totalChunks) * 90), totalItems,
            counters.successCount + counters.failureCount,
            options.startChunkMessage(currentChunk, totalChunks),
            {
                currentChunk, totalChunks, successCount: counters.successCount,
                failureCount: counters.failureCount
            }
        );

        const chunkResults = await Promise.all(batchItems.map((item) => options.processItem(item)));
        this._accumulateResults(chunkResults, results, counters);
        await SmpProgressReporter.report(
            commandId, command, SmpProgressStatuses.IN_PROGRESS,
            Math.round(5 + ((chunkIndex + 1) / totalChunks) * 90), totalItems,
            counters.successCount + counters.failureCount,
            `Completed chunk ${currentChunk}/${totalChunks}. ${counters.successCount} successful, ${counters.failureCount} failed so far.`,
            {
                currentChunk, totalChunks, successCount: counters.successCount,
                failureCount: counters.failureCount, chunkResults
            }
        );
        if (currentChunk < totalChunks) {
            await delay(1000);
        }
    }

    private static async _runChunkedBatch<TItem, TResult extends { success: boolean }>(
        options: SmpBatchRunOptions<TItem, TResult>
    ) {
        const {command, commandId, items} = options;
        const totalItems = items.length;
        const chunks = chunk(items, SMP_BATCH_CHUNK_SIZE);
        const totalChunks = chunks.length;
        const counters: SmpBatchCounters = {successCount: 0, failureCount: 0};
        const results: TResult[] = [];

        await SmpProgressReporter.report(
            commandId, command, SmpProgressStatuses.STARTED, 0, totalItems, 0,
            options.startedMessage, options.startedPayload
        );
        await SmpProgressReporter.report(
            commandId, command, SmpProgressStatuses.IN_PROGRESS, 5, totalItems, 0,
            options.planMessage(totalItems, totalChunks),
            {[options.totalKey]: totalItems, chunks: totalChunks, chunkSize: SMP_BATCH_CHUNK_SIZE}
        );

        const context: SmpBatchRunContext<TResult> = {
            command, commandId, totalItems, totalChunks, counters, results
        };
        for (let index = 0; index < chunks.length; index++) {
            await this._runBatchChunk(context, chunks[index], index, options);
        }

        await SmpProgressReporter.report(
            commandId, command, SmpProgressStatuses.COMPLETED, 100, totalItems,
            counters.successCount + counters.failureCount, options.completedMessage(counters),
            options.completedSummary(counters, totalChunks, results)
        );
        return {results, counters, completedInChunks: totalChunks};
    }

    private static async _scanTextNodesChunked(node: BaseNode, nodeId: string, chunkSize: number, commandId: string) {
        if (!Number.isInteger(chunkSize) || chunkSize < 1) {
            const message = "chunkSize must be a positive integer";
            await this._reportBatchError(SmpCommandNames.SCAN_TEXT_NODES, commandId, message);
            throw new Error(message);
        }

        try {
            const {chunks, totalNodes} = await this._prepareScanChunks(node, nodeId, chunkSize, commandId);
            const context: SmpScanRunContext = {
                commandId, totalNodes, totalChunks: chunks.length,
                processedNodes: 0, chunksProcessed: 0, textNodes: []
            };
            for (let index = 0; index < chunks.length; index++) {
                await this._processScanChunk(context, chunks[index], index);
            }
            await this._reportScanCompleted(context);
            return {
                success: !0,
                message: `Chunked scan complete. Found ${context.textNodes.length} text nodes.`,
                totalNodes: context.textNodes.length, processedNodes: context.processedNodes,
                chunks: context.chunksProcessed, textNodes: context.textNodes, commandId
            };
        }
        catch (error) {
            await this._reportBatchError(
                SmpCommandNames.SCAN_TEXT_NODES, commandId, SmpPluginUtils.toErrorMessage(error)
            );
            throw error;
        }
    }

    private static async _scanTextNodesPlain(node: BaseNode, nodeId: string, commandId: string) {
        try {
            await SmpProgressReporter.report(
                commandId, SmpCommandNames.SCAN_TEXT_NODES, SmpProgressStatuses.STARTED,
                0, 1, 0, `Starting scan of node "${node.name || nodeId}" without chunking`, null
            );
            const textNodes: SmpPluginTypes.SafeTextNode[] = [];
            await this._findTextNodes(node, [], 0, textNodes);
            await SmpProgressReporter.report(
                commandId, SmpCommandNames.SCAN_TEXT_NODES, SmpProgressStatuses.COMPLETED,
                100, textNodes.length, textNodes.length,
                `Scan complete. Found ${textNodes.length} text nodes.`, {textNodes}
            );
            return {
                success: !0, message: `Scanned ${textNodes.length} text nodes.`,
                count: textNodes.length, textNodes, commandId
            };
        }
        catch (error) {
            const message = SmpPluginUtils.toErrorMessage(error);
            console.error("Error scanning text nodes:", error);
            await this._reportBatchError(
                SmpCommandNames.SCAN_TEXT_NODES, commandId, `Error scanning text nodes: ${message}`, message
            );
            throw new Error(`Error scanning text nodes: ${message}`);
        }
    }

    private static async _setAnnotation(entry: SmpAnnotationInput): Promise<SmpSetAnnotationOutcome> {
        if (!entry.nodeId) {
            return {success: !1, error: "Missing nodeId"};
        }
        if (!entry.labelMarkdown) {
            return {success: !1, error: "Missing labelMarkdown"};
        }

        try {
            const node = await figma.getNodeByIdAsync(entry.nodeId);
            if (!node) {
                return {success: !1, error: `Node not found: ${entry.nodeId}`};
            }
            if (!("annotations" in node)) {
                return {success: !1, error: `Node type ${node.type} does not support annotations`};
            }

            const draft: SmpAnnotationDraft = {labelMarkdown: entry.labelMarkdown};
            if (entry.categoryId) {
                draft.categoryId = entry.categoryId;
            }
            if (Array.isArray(entry.properties) && entry.properties.length > 0) {
                draft.properties = entry.properties;
            }

            const annotatable = node as SceneNode & AnnotationsMixin;
            annotatable.annotations = [draft];
            return {
                success: !0, nodeId: annotatable.id, name: annotatable.name,
                annotations: annotatable.annotations
            };
        }
        catch (error) {
            return {success: !1, error: SmpPluginUtils.toErrorMessage(error)};
        }
    }

    private static async _setNodeTextContent(nodeId: string, text: string): Promise<void> {
        try {
            const node = await SmpNodeResolver.requireTextNode(nodeId);
            await figma.loadFontAsync(node.fontName as FontName);
            await SmpSetCharacters.setCharacters(node, text);
        }
        catch (error) {
            throw new Error(`Error setting text content: ${SmpPluginUtils.toErrorMessage(error)}`);
        }
    }
}
