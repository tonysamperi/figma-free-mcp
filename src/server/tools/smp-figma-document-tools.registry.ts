import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
//
import type {SmpMcpToolDependencies} from "../smp-mcp-tool-dependencies.interface.js";
import {SmpFigmaNodeSerializer} from "../../shared/smp-figma-node-serializer.class.js";

export function smpRegisterDocumentTools(server: McpServer, dependencies: SmpMcpToolDependencies): void {
    const {sendCommandToFigma} = dependencies;

    // Document Info Tool
    server.tool(
        "get_document_info",
        "Get detailed information about the current Figma document",
        {},
        async () => {
            try {
                const result = await sendCommandToFigma("get_document_info");
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(result)
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error getting document info: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Selection Tool
    server.tool(
        "get_selection",
        "Get information about the current selection in Figma",
        {},
        async () => {
            try {
                const result = await sendCommandToFigma("get_selection");
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(result)
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error getting selection: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Read My Design Tool
    server.tool(
        "read_my_design",
        "Get detailed information about the current selection in Figma, including all node details",
        {},
        async () => {
            try {
                const result = await sendCommandToFigma("read_my_design", {});
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(result)
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error getting node info: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Node Info Tool
    server.tool(
        "get_node_info",
        "Get detailed information about a specific node in Figma",
        {
            nodeId: z.string().describe("The ID of the node to get information about")
        },
        async ({nodeId}) => {
            try {
                const result = await sendCommandToFigma("get_node_info", {nodeId});
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(SmpFigmaNodeSerializer.filterFigmaNode(result))
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error getting node info: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Nodes Info Tool
    server.tool(
        "get_nodes_info",
        "Get detailed information about multiple nodes in Figma",
        {
            nodeIds: z.array(z.string()).describe("Array of node IDs to get information about")
        },
        async ({nodeIds}) => {
            try {
                const results = await Promise.all(
                    nodeIds.map(async (nodeId) => {
                        const result = await sendCommandToFigma("get_node_info", {nodeId});
                        return {nodeId, info: result};
                    })
                );
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(results.map((result) => SmpFigmaNodeSerializer.filterFigmaNode(result.info)))
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error getting nodes info: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Export Node as Image Tool
    server.tool(
        "export_node_as_image",
        "Export a node as an image from Figma",
        {
            nodeId: z.string().describe("The ID of the node to export"),
            format: z
                .enum(["PNG", "JPG", "SVG", "PDF"])
                .optional()
                .describe("Export format"),
            scale: z.number().positive().optional().describe("Export scale")
        },
        async ({nodeId, format, scale}) => {
            try {
                const resolvedFormat = format || "PNG";
                const result = await sendCommandToFigma("export_node_as_image", {
                    nodeId,
                    format: resolvedFormat,
                    scale: scale || 1
                });
                const typedResult = result as { imageData?: string; mimeType?: string; svg?: string };

                if (resolvedFormat === "SVG") {
                    return {
                        content: [
                            {
                                type: "text",
                                text: typedResult.svg ?? ""
                            }
                        ]
                    };
                }

                return {
                    content: [
                        {
                            type: "image",
                            data: typedResult.imageData ?? "",
                            mimeType: typedResult.mimeType || "image/png"
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error exporting node as image: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Export Nodes as SVG Tool
    server.tool(
        "export_nodes_as_svg",
        "Export one or more nodes as SVG markup from Figma in bulk",
        {
            nodeIds: z.array(z.string().min(1)).min(1).describe("Array of node IDs to export as SVG")
        },
        async ({nodeIds}) => {
            try {
                const result = await sendCommandToFigma("export_nodes_as_svg", {nodeIds});
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(result)
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error exporting nodes as SVG: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Get Styles Tool
    server.tool(
        "get_styles",
        "Get all styles from the current Figma document",
        {},
        async () => {
            try {
                const result = await sendCommandToFigma("get_styles");
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(result)
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error getting styles: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Get Annotations Tool
    server.tool(
        "get_annotations",
        "Get all annotations in the current document or specific node",
        {
            nodeId: z.string().describe("node ID to get annotations for specific node"),
            includeCategories: z.boolean().optional().default(true).describe("Whether to include category information")
        },
        async ({nodeId, includeCategories}) => {
            try {
                const result = await sendCommandToFigma("get_annotations", {
                    nodeId,
                    includeCategories
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(result)
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error getting annotations: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Text Node Scanning Tool
    server.tool(
        "scan_text_nodes",
        "Scan all text nodes in the selected Figma node",
        {
            nodeId: z.string().describe("ID of the node to scan")
        },
        async ({nodeId}) => {
            try {
                // Initial response to indicate we're starting the process
                const initialStatus = {
                    type: "text" as const,
                    text: "Starting text node scanning. This may take a moment for large designs..."
                };
    
                // Use the plugin's scan_text_nodes function with chunking flag
                const result = await sendCommandToFigma("scan_text_nodes", {
                    nodeId,
                    useChunking: true,  // Enable chunking on the plugin side
                    chunkSize: 10       // Process 10 nodes at a time
                });
    
                // If the result indicates chunking was used, format the response accordingly
                if (result && typeof result === "object" && "chunks" in result) {
                    const typedResult = result as {
                        success: boolean,
                        totalNodes: number,
                        processedNodes: number,
                        chunks: number,
                        textNodes: Array<unknown>
                    };
    
                    const summaryText = `
            Scan completed:
            - Found ${typedResult.totalNodes} text nodes
            - Processed in ${typedResult.chunks} chunks
            `;
    
                    return {
                        content: [
                            initialStatus,
                            {
                                type: "text" as const,
                                text: summaryText
                            },
                            {
                                type: "text" as const,
                                text: JSON.stringify(typedResult.textNodes, null, 2)
                            }
                        ]
                    };
                }
    
                // If chunking wasn't used or wasn't reported in the result format, return the result as is
                return {
                    content: [
                        initialStatus,
                        {
                            type: "text",
                            text: JSON.stringify(result, null, 2)
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error scanning text nodes: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Node Type Scanning Tool
    server.tool(
        "scan_nodes_by_types",
        "Scan for child nodes with specific types in the selected Figma node",
        {
            nodeId: z.string().describe("ID of the node to scan"),
            types: z.array(z.string()).describe("Array of node types to find in the child nodes (e.g. ['COMPONENT', 'FRAME'])")
        },
        async ({nodeId, types}) => {
            try {
                // Initial response to indicate we're starting the process
                const initialStatus = {
                    type: "text" as const,
                    text: `Starting node type scanning for types: ${types.join(", ")}...`
                };
    
                // Use the plugin's scan_nodes_by_types function
                const result = await sendCommandToFigma("scan_nodes_by_types", {
                    nodeId,
                    types
                });
    
                // Format the response
                if (result && typeof result === "object" && "matchingNodes" in result) {
                    const typedResult = result as {
                        success: boolean,
                        count: number,
                        matchingNodes: Array<{
                            id: string,
                            name: string,
                            type: string,
                            bbox: {
                                x: number,
                                y: number,
                                width: number,
                                height: number
                            }
                        }>,
                        searchedTypes: Array<string>
                    };
    
                    const summaryText = `Scan completed: Found ${typedResult.count} nodes matching types: ${typedResult.searchedTypes.join(", ")}`;
    
                    return {
                        content: [
                            initialStatus,
                            {
                                type: "text" as const,
                                text: summaryText
                            },
                            {
                                type: "text" as const,
                                text: JSON.stringify(typedResult.matchingNodes, null, 2)
                            }
                        ]
                    };
                }
    
                // If the result is in an unexpected format, return it as is
                return {
                    content: [
                        initialStatus,
                        {
                            type: "text",
                            text: JSON.stringify(result, null, 2)
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error scanning nodes by types: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );
}
