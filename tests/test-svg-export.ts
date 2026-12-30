import {mkdir, writeFile} from "node:fs/promises";
import path from "node:path";
//
import {SMP_FIGMA_COMMANDS} from "../src/server/smp-figma-command.const.js";
import {SmpFigmaWebsocketClient} from "../src/server/smp-figma-websocket-client.class.js";

const DEFAULT_TARGET = "https://www.figma.com/design/gwQ7q59nu16fDEA7J2uF2N/Gilmouring-FX-%E2%80%94-Styles?node-id=16-381&t=S7beL7jqboqzY1to-4";
const DEFAULT_OUTPUT_DIR = path.resolve(process.cwd(), "svg-export-test");
const DEFAULT_WS_URL = "ws://127.0.0.1:3055";

type NodeInfo = {
    children?: Array<{ id: string; name?: string; type?: string }>;
    id: string;
    name?: string;
    type?: string;
};

type BulkSvgResult = {
    errorCount: number;
    results: Array<{
        error?: string;
        name?: string;
        nodeId: string;
        svg?: string;
    }>;
    successCount: number;
    totalCount: number;
};

function parseNodeId(input: string): string {
    if (!input.startsWith("http")) return input.replace(/-/g, ":");
    const url = new URL(input);
    const nodeId = url.searchParams.get("node-id");
    if (!nodeId) throw new Error(`Missing node-id query parameter in URL: ${input}`);
    return nodeId.replace(/-/g, ":");
}

function sanitiseFileName(value: string): string {
    return value
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "") || "node";
}

async function run(): Promise<void> {
    const targetInput = process.argv[2] ?? DEFAULT_TARGET;
    const outputDir = path.resolve(process.cwd(), process.argv[3] ?? DEFAULT_OUTPUT_DIR);
    const wsUrl = process.argv[4] ?? DEFAULT_WS_URL;
    const parentNodeId = parseNodeId(targetInput);

    console.log(`[1/4] Connecting to ${wsUrl}...`);
    const client = new SmpFigmaWebsocketClient(wsUrl, (message) => console.log(`[ws] ${message}`), "SVG Export Test");
    const session = await client.requestAccess("SVG Export Test", 120_000);
    console.log(`[connected] Document: "${session.documentName}" (${session.documentId}), role: ${session.role}`);

    console.log(`[2/4] Fetching node info for ${parentNodeId}...`);
    const nodeInfo = await client.send(SMP_FIGMA_COMMANDS.GET_NODE_INFO, {nodeId: parentNodeId}) as NodeInfo;
    const children = Array.isArray(nodeInfo.children) ? nodeInfo.children : [];
    const targetNodes = children.length ? children : [{id: nodeInfo.id, name: nodeInfo.name, type: nodeInfo.type}];
    const nodeIds = targetNodes.map((child) => child.id);
    console.log(`[found] Parent "${nodeInfo.name ?? nodeInfo.id}" (${nodeInfo.type ?? "UNKNOWN"}) -> ${nodeIds.length} node(s) to export`);

    console.log(`[3/4] Calling export_nodes_as_svg for ${nodeIds.length} node(s)...`);
    const exportResult = await client.send(SMP_FIGMA_COMMANDS.EXPORT_NODES_AS_SVG, {nodeIds}, 120_000) as BulkSvgResult;

    console.log(`[4/4] Saving outputs to ${outputDir}...`);
    await mkdir(outputDir, {recursive: true});

    const summaryEntries = [];
    for (const entry of exportResult.results) {
        if (typeof entry.svg === "string") {
            const fileName = `${sanitiseFileName(entry.name ?? "node")}__${sanitiseFileName(entry.nodeId)}.svg`;
            const filePath = path.join(outputDir, fileName);
            await writeFile(filePath, entry.svg, "utf8");
            const trimmed = entry.svg.trimStart();
            summaryEntries.push({
                nodeId: entry.nodeId,
                name: entry.name ?? null,
                file: fileName,
                bytes: Buffer.byteLength(entry.svg, "utf8"),
                startsWithSvg: trimmed.startsWith("<svg"),
                preview: entry.svg.slice(0, 140)
            });
            console.log(`  OK  ${entry.nodeId} (${entry.name ?? "unnamed"}) -> ${fileName} (${Buffer.byteLength(entry.svg, "utf8")} bytes)`);
        }
        else {
            summaryEntries.push({
                nodeId: entry.nodeId,
                name: entry.name ?? null,
                error: entry.error ?? "Missing SVG payload"
            });
            console.error(`  ERR ${entry.nodeId}: ${entry.error ?? "Missing SVG payload"}`);
        }
    }

    const summary = {
        parentNodeId,
        parentName: nodeInfo.name ?? null,
        totalCount: exportResult.totalCount,
        successCount: exportResult.successCount,
        errorCount: exportResult.errorCount,
        entries: summaryEntries
    };
    await writeFile(path.join(outputDir, "summary.json"), JSON.stringify(summary, null, 2), "utf8");
    console.log(`Done: ${exportResult.successCount}/${exportResult.totalCount} exported to ${outputDir}`);
    process.exit(exportResult.errorCount > 0 ? 1 : 0);
}

run().catch((error) => {
    console.error("SVG export test failed:", error instanceof Error ? error.message : String(error));
    process.exit(1);
});
