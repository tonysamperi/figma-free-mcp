import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
//
import type {SmpMcpToolDependencies} from "../smp-mcp-tool-dependencies.interface.js";

export function smpRegisterLayoutTools(server: McpServer, dependencies: SmpMcpToolDependencies): void {
    const {sendCommandToFigma} = dependencies;

    // Set Annotation Tool
    server.tool(
        "set_annotation",
        "Create or update an annotation",
        {
            nodeId: z.string().describe("The ID of the node to annotate"),
            annotationId: z.string().optional().describe("The ID of the annotation to update (if updating existing annotation)"),
            labelMarkdown: z.string().describe("The annotation text in markdown format"),
            categoryId: z.string().optional().describe("The ID of the annotation category"),
            properties: z.array(z.object({
                type: z.string()
            })).optional().describe("Additional properties for the annotation")
        },
        async ({nodeId, annotationId, labelMarkdown, categoryId, properties}) => {
            try {
                const result = await sendCommandToFigma("set_annotation", {
                    nodeId,
                    annotationId,
                    labelMarkdown,
                    categoryId,
                    properties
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
                            text: `Error setting annotation: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Set Multiple Annotations Tool
    server.tool(
        "set_multiple_annotations",
        "Set multiple annotations parallelly in a node",
        {
            nodeId: z
                .string()
                .describe("The ID of the node containing the elements to annotate"),
            annotations: z
                .array(
                    z.object({
                        nodeId: z.string().describe("The ID of the node to annotate"),
                        labelMarkdown: z.string().describe("The annotation text in markdown format"),
                        categoryId: z.string().optional().describe("The ID of the annotation category"),
                        annotationId: z.string().optional().describe("The ID of the annotation to update (if updating existing annotation)"),
                        properties: z.array(z.object({
                            type: z.string()
                        })).optional().describe("Additional properties for the annotation")
                    })
                )
                .describe("Array of annotations to apply")
        },
        async ({nodeId, annotations}) => {
            try {
                if (!annotations || annotations.length === 0) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: "No annotations provided"
                            }
                        ]
                    };
                }
    
                // Initial response to indicate we're starting the process
                const initialStatus = {
                    type: "text" as const,
                    text: `Starting annotation process for ${annotations.length} nodes. This will be processed in batches of 5...`
                };
    
                // Track overall progress
                let totalProcessed = 0;
                const totalToProcess = annotations.length;
    
                // Use the plugin's set_multiple_annotations function with chunking
                const result = await sendCommandToFigma("set_multiple_annotations", {
                    nodeId,
                    annotations
                });
    
                // Cast the result to a specific type to work with it safely
                interface AnnotationResult {
                    success: boolean;
                    nodeId: string;
                    annotationsApplied?: number;
                    annotationsFailed?: number;
                    totalAnnotations?: number;
                    completedInChunks?: number;
                    results?: Array<{
                        success: boolean;
                        nodeId: string;
                        error?: string;
                        annotationId?: string;
                    }>;
                }
    
                const typedResult = result as AnnotationResult;
    
                // Format the results for display
                const success = typedResult.annotationsApplied && typedResult.annotationsApplied > 0;
                const progressText = `
          Annotation process completed:
          - ${typedResult.annotationsApplied || 0} of ${totalToProcess} successfully applied
          - ${typedResult.annotationsFailed || 0} failed
          - Processed in ${typedResult.completedInChunks || 1} batches
          `;
    
                // Detailed results
                const detailedResults = typedResult.results || [];
                const failedResults = detailedResults.filter(item => !item.success);
    
                // Create the detailed part of the response
                let detailedResponse = "";
                if (failedResults.length > 0) {
                    detailedResponse = `\n\nNodes that failed:\n${failedResults.map(item =>
                        `- ${item.nodeId}: ${item.error || "Unknown error"}`
                    ).join("\n")}`;
                }
    
                return {
                    content: [
                        initialStatus,
                        {
                            type: "text" as const,
                            text: progressText + detailedResponse
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting multiple annotations: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Set Layout Mode Tool
    server.tool(
        "set_layout_mode",
        "Set the layout mode and wrap behavior of a frame in Figma",
        {
            nodeId: z.string().describe("The ID of the frame to modify"),
            layoutMode: z.enum(["NONE", "HORIZONTAL", "VERTICAL"]).describe("Layout mode for the frame"),
            layoutWrap: z.enum(["NO_WRAP", "WRAP"]).optional().describe("Whether the auto-layout frame wraps its children")
        },
        async ({nodeId, layoutMode, layoutWrap}) => {
            try {
                const result = await sendCommandToFigma("set_layout_mode", {
                    nodeId,
                    layoutMode,
                    layoutWrap: layoutWrap || "NO_WRAP"
                });
                const typedResult = result as { name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Set layout mode of frame "${typedResult.name}" to ${layoutMode}${layoutWrap ? ` with ${layoutWrap}` : ""}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting layout mode: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Set Padding Tool
    server.tool(
        "set_padding",
        "Set padding values for an auto-layout frame in Figma",
        {
            nodeId: z.string().describe("The ID of the frame to modify"),
            paddingTop: z.number().optional().describe("Top padding value"),
            paddingRight: z.number().optional().describe("Right padding value"),
            paddingBottom: z.number().optional().describe("Bottom padding value"),
            paddingLeft: z.number().optional().describe("Left padding value")
        },
        async ({nodeId, paddingTop, paddingRight, paddingBottom, paddingLeft}) => {
            try {
                const result = await sendCommandToFigma("set_padding", {
                    nodeId,
                    paddingTop,
                    paddingRight,
                    paddingBottom,
                    paddingLeft
                });
                const typedResult = result as { name: string };
    
                // Create a message about which padding values were set
                const paddingMessages = [];
                if (paddingTop !== undefined) {
                    paddingMessages.push(`top: ${paddingTop}`);
                }
                if (paddingRight !== undefined) {
                    paddingMessages.push(`right: ${paddingRight}`);
                }
                if (paddingBottom !== undefined) {
                    paddingMessages.push(`bottom: ${paddingBottom}`);
                }
                if (paddingLeft !== undefined) {
                    paddingMessages.push(`left: ${paddingLeft}`);
                }
    
                const paddingText = paddingMessages.length > 0
                    ? `padding (${paddingMessages.join(", ")})`
                    : "padding";
    
                return {
                    content: [
                        {
                            type: "text",
                            text: `Set ${paddingText} for frame "${typedResult.name}"`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting padding: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Set Axis Align Tool
    server.tool(
        "set_axis_align",
        "Set primary and counter axis alignment for an auto-layout frame in Figma",
        {
            nodeId: z.string().describe("The ID of the frame to modify"),
            primaryAxisAlignItems: z
                .enum(["MIN", "MAX", "CENTER", "SPACE_BETWEEN"])
                .optional()
                .describe("Primary axis alignment (MIN/MAX = left/right in horizontal, top/bottom in vertical). Note: When set to SPACE_BETWEEN, itemSpacing will be ignored as children will be evenly spaced."),
            counterAxisAlignItems: z
                .enum(["MIN", "MAX", "CENTER", "BASELINE"])
                .optional()
                .describe("Counter axis alignment (MIN/MAX = top/bottom in horizontal, left/right in vertical)")
        },
        async ({nodeId, primaryAxisAlignItems, counterAxisAlignItems}) => {
            try {
                const result = await sendCommandToFigma("set_axis_align", {
                    nodeId,
                    primaryAxisAlignItems,
                    counterAxisAlignItems
                });
                const typedResult = result as { name: string };
    
                // Create a message about which alignments were set
                const alignMessages = [];
                if (primaryAxisAlignItems !== undefined) {
                    alignMessages.push(`primary: ${primaryAxisAlignItems}`);
                }
                if (counterAxisAlignItems !== undefined) {
                    alignMessages.push(`counter: ${counterAxisAlignItems}`);
                }
    
                const alignText = alignMessages.length > 0
                    ? `axis alignment (${alignMessages.join(", ")})`
                    : "axis alignment";
    
                return {
                    content: [
                        {
                            type: "text",
                            text: `Set ${alignText} for frame "${typedResult.name}"`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting axis alignment: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Set Layout Sizing Tool
    server.tool(
        "set_layout_sizing",
        "Set horizontal and vertical sizing modes for an auto-layout frame in Figma",
        {
            nodeId: z.string().describe("The ID of the frame to modify"),
            layoutSizingHorizontal: z
                .enum(["FIXED", "HUG", "FILL"])
                .optional()
                .describe("Horizontal sizing mode (HUG for frames/text only, FILL for auto-layout children only)"),
            layoutSizingVertical: z
                .enum(["FIXED", "HUG", "FILL"])
                .optional()
                .describe("Vertical sizing mode (HUG for frames/text only, FILL for auto-layout children only)")
        },
        async ({nodeId, layoutSizingHorizontal, layoutSizingVertical}) => {
            try {
                const result = await sendCommandToFigma("set_layout_sizing", {
                    nodeId,
                    layoutSizingHorizontal,
                    layoutSizingVertical
                });
                const typedResult = result as { name: string };
    
                // Create a message about which sizing modes were set
                const sizingMessages = [];
                if (layoutSizingHorizontal !== undefined) {
                    sizingMessages.push(`horizontal: ${layoutSizingHorizontal}`);
                }
                if (layoutSizingVertical !== undefined) {
                    sizingMessages.push(`vertical: ${layoutSizingVertical}`);
                }
    
                const sizingText = sizingMessages.length > 0
                    ? `layout sizing (${sizingMessages.join(", ")})`
                    : "layout sizing";
    
                return {
                    content: [
                        {
                            type: "text",
                            text: `Set ${sizingText} for frame "${typedResult.name}"`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting layout sizing: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Set Item Spacing Tool
    server.tool(
        "set_item_spacing",
        "Set distance between children in an auto-layout frame",
        {
            nodeId: z.string().describe("The ID of the frame to modify"),
            itemSpacing: z.number().optional().describe("Distance between children. Note: This value will be ignored if primaryAxisAlignItems is set to SPACE_BETWEEN."),
            counterAxisSpacing: z.number().optional().describe("Distance between wrapped rows/columns. Only works when layoutWrap is set to WRAP.")
        },
        async ({nodeId, itemSpacing, counterAxisSpacing}) => {
            try {
                const params: Record<string, unknown> = {nodeId};
                if (itemSpacing !== undefined) {
                    params.itemSpacing = itemSpacing;
                }
                if (counterAxisSpacing !== undefined) {
                    params.counterAxisSpacing = counterAxisSpacing;
                }
    
                const result = await sendCommandToFigma("set_item_spacing", params);
                const typedResult = result as { name: string, itemSpacing?: number, counterAxisSpacing?: number };
    
                let message = `Updated spacing for frame "${typedResult.name}":`;
                if (itemSpacing !== undefined) {
                    message += ` itemSpacing=${itemSpacing}`;
                }
                if (counterAxisSpacing !== undefined) {
                    message += ` counterAxisSpacing=${counterAxisSpacing}`;
                }
    
                return {
                    content: [
                        {
                            type: "text",
                            text: message
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting spacing: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );
}
