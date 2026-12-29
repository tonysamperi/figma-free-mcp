import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
//
import type {SmpMcpToolDependencies} from "../smp-mcp-tool-dependencies.interface.js";
import {SmpImageSourceValidator} from "../smp-image-source-validator.class.js";

export function smpRegisterNodeTools(server: McpServer, dependencies: SmpMcpToolDependencies): void {
    const {readFile, sendCommandToFigma} = dependencies;

    server.tool(
        "create_node_from_svg",
        "Create a vector node from SVG markup in Figma",
        {
            svg: z.string().min(1).describe("SVG markup to import"),
            x: z.number().optional().describe("X position inside the parent"),
            y: z.number().optional().describe("Y position inside the parent"),
            width: z.number().positive().optional().describe("Imported node width"),
            height: z.number().positive().optional().describe("Imported node height"),
            name: z.string().optional().describe("Optional name for the imported node"),
            parentId: z.string().optional().describe("Optional parent node ID")
        },
        async ({svg, x, y, width, height, name, parentId}) => {
            try {
                const result = await sendCommandToFigma("create_node_from_svg", {svg, x, y, width, height, name, parentId});
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created SVG node ${JSON.stringify(result)}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error creating SVG node: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Create Rectangle Tool
    server.tool(
        "create_rectangle",
        "Create a new rectangle in Figma",
        {
            x: z.number().describe("X position"),
            y: z.number().describe("Y position"),
            width: z.number().describe("Width of the rectangle"),
            height: z.number().describe("Height of the rectangle"),
            name: z.string().optional().describe("Optional name for the rectangle"),
            parentId: z
                .string()
                .optional()
                .describe("Optional parent node ID to append the rectangle to")
        },
        async ({x, y, width, height, name, parentId}) => {
            try {
                const result = await sendCommandToFigma("create_rectangle", {
                    x,
                    y,
                    width,
                    height,
                    name: name || "Rectangle",
                    parentId
                });
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created rectangle "${JSON.stringify(result)}"`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error creating rectangle: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Create Frame Tool
    server.tool(
        "create_frame",
        "Create a new frame in Figma",
        {
            x: z.number().describe("X position"),
            y: z.number().describe("Y position"),
            width: z.number().describe("Width of the frame"),
            height: z.number().describe("Height of the frame"),
            name: z.string().optional().describe("Optional name for the frame"),
            parentId: z
                .string()
                .optional()
                .describe("Optional parent node ID to append the frame to"),
            fillColor: z
                .object({
                    r: z.number().min(0).max(1).describe("Red component (0-1)"),
                    g: z.number().min(0).max(1).describe("Green component (0-1)"),
                    b: z.number().min(0).max(1).describe("Blue component (0-1)"),
                    a: z
                        .number()
                        .min(0)
                        .max(1)
                        .optional()
                        .describe("Alpha component (0-1)")
                })
                .optional()
                .describe("Fill color in RGBA format"),
            strokeColor: z
                .object({
                    r: z.number().min(0).max(1).describe("Red component (0-1)"),
                    g: z.number().min(0).max(1).describe("Green component (0-1)"),
                    b: z.number().min(0).max(1).describe("Blue component (0-1)"),
                    a: z
                        .number()
                        .min(0)
                        .max(1)
                        .optional()
                        .describe("Alpha component (0-1)")
                })
                .optional()
                .describe("Stroke color in RGBA format"),
            strokeWeight: z.number().positive().optional().describe("Stroke weight"),
            layoutMode: z.enum(["NONE", "HORIZONTAL", "VERTICAL"]).optional().describe("Auto-layout mode for the frame"),
            layoutWrap: z.enum(["NO_WRAP", "WRAP"]).optional().describe("Whether the auto-layout frame wraps its children"),
            paddingTop: z.number().optional().describe("Top padding for auto-layout frame"),
            paddingRight: z.number().optional().describe("Right padding for auto-layout frame"),
            paddingBottom: z.number().optional().describe("Bottom padding for auto-layout frame"),
            paddingLeft: z.number().optional().describe("Left padding for auto-layout frame"),
            primaryAxisAlignItems: z
                .enum(["MIN", "MAX", "CENTER", "SPACE_BETWEEN"])
                .optional()
                .describe("Primary axis alignment for auto-layout frame. Note: When set to SPACE_BETWEEN, itemSpacing will be ignored as children will be evenly spaced."),
            counterAxisAlignItems: z.enum(["MIN", "MAX", "CENTER", "BASELINE"]).optional().describe("Counter axis alignment for auto-layout frame"),
            layoutSizingHorizontal: z.enum(["FIXED", "HUG", "FILL"]).optional().describe("Horizontal sizing mode for auto-layout frame"),
            layoutSizingVertical: z.enum(["FIXED", "HUG", "FILL"]).optional().describe("Vertical sizing mode for auto-layout frame"),
            itemSpacing: z
                .number()
                .optional()
                .describe("Distance between children in auto-layout frame. Note: This value will be ignored if primaryAxisAlignItems is set to SPACE_BETWEEN.")
        },
        async ({
                   x,
                   y,
                   width,
                   height,
                   name,
                   parentId,
                   fillColor,
                   strokeColor,
                   strokeWeight,
                   layoutMode,
                   layoutWrap,
                   paddingTop,
                   paddingRight,
                   paddingBottom,
                   paddingLeft,
                   primaryAxisAlignItems,
                   counterAxisAlignItems,
                   layoutSizingHorizontal,
                   layoutSizingVertical,
                   itemSpacing
                }) => {
            try {
                const result = await sendCommandToFigma("create_frame", {
                    x,
                    y,
                    width,
                    height,
                    name: name || "Frame",
                    parentId,
                    fillColor: fillColor || {r: 1, g: 1, b: 1, a: 1},
                    strokeColor: strokeColor,
                    strokeWeight: strokeWeight,
                    layoutMode,
                    layoutWrap,
                    paddingTop,
                    paddingRight,
                    paddingBottom,
                    paddingLeft,
                    primaryAxisAlignItems,
                    counterAxisAlignItems,
                    layoutSizingHorizontal,
                    layoutSizingVertical,
                    itemSpacing
                });
                const typedResult = result as { name: string; id: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created frame "${typedResult.name}" with ID: ${typedResult.id}. Use the ID as the parentId to appendChild inside this frame.`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error creating frame: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Create Text Tool
    server.tool(
        "create_text",
        "Create a new text element in Figma",
        {
            x: z.number().describe("X position"),
            y: z.number().describe("Y position"),
            text: z.string().describe("Text content"),
            fontSize: z.number().optional().describe("Font size (default: 14)"),
            fontWeight: z
                .number()
                .optional()
                .describe("Font weight (e.g., 400 for Regular, 700 for Bold)"),
            fontColor: z
                .object({
                    r: z.number().min(0).max(1).describe("Red component (0-1)"),
                    g: z.number().min(0).max(1).describe("Green component (0-1)"),
                    b: z.number().min(0).max(1).describe("Blue component (0-1)"),
                    a: z
                        .number()
                        .min(0)
                        .max(1)
                        .optional()
                        .describe("Alpha component (0-1)")
                })
                .optional()
                .describe("Font color in RGBA format"),
            name: z
                .string()
                .optional()
                .describe("Semantic layer name for the text node"),
            parentId: z
                .string()
                .optional()
                .describe("Optional parent node ID to append the text to")
        },
        async ({x, y, text, fontSize, fontWeight, fontColor, name, parentId}) => {
            try {
                const result = await sendCommandToFigma("create_text", {
                    x,
                    y,
                    text,
                    fontSize: fontSize || 14,
                    fontWeight: fontWeight || 400,
                    fontColor: fontColor || {r: 0, g: 0, b: 0, a: 1},
                    name: name || "Text",
                    parentId
                });
                const typedResult = result as { name: string; id: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created text "${typedResult.name}" with ID: ${typedResult.id}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error creating text: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Set Fill Color Tool
    server.tool(
        "set_fill_color",
        "Set the fill color of a node in Figma can be TextNode or FrameNode",
        {
            nodeId: z.string().describe("The ID of the node to modify"),
            r: z.number().min(0).max(1).describe("Red component (0-1)"),
            g: z.number().min(0).max(1).describe("Green component (0-1)"),
            b: z.number().min(0).max(1).describe("Blue component (0-1)"),
            a: z.number().min(0).max(1).optional().describe("Alpha component (0-1)")
        },
        async ({nodeId, r, g, b, a}) => {
            try {
                const result = await sendCommandToFigma("set_fill_color", {
                    nodeId,
                    color: {r, g, b, a: a ?? 1}
                });
                const typedResult = result as { name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Set fill color of node "${typedResult.name
                            }" to RGBA(${r}, ${g}, ${b}, ${a ?? 1})`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting fill color: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Set Stroke Color Tool
    server.tool(
        "set_stroke_color",
        "Set the stroke color of a node in Figma",
        {
            nodeId: z.string().describe("The ID of the node to modify"),
            r: z.number().min(0).max(1).describe("Red component (0-1)"),
            g: z.number().min(0).max(1).describe("Green component (0-1)"),
            b: z.number().min(0).max(1).describe("Blue component (0-1)"),
            a: z.number().min(0).max(1).optional().describe("Alpha component (0-1)"),
            weight: z.number().positive().optional().describe("Stroke weight")
        },
        async ({nodeId, r, g, b, a, weight}) => {
            try {
                const result = await sendCommandToFigma("set_stroke_color", {
                    nodeId,
                    color: {r, g, b, a: a ?? 1},
                    weight: weight || 1
                });
                const typedResult = result as { name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Set stroke color of node "${typedResult.name
                            }" to RGBA(${r}, ${g}, ${b}, ${a ?? 1}) with weight ${weight || 1}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting stroke color: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Move Node Tool
    server.tool(
        "move_node",
        "Move a node to a new position in Figma",
        {
            nodeId: z.string().describe("The ID of the node to move"),
            x: z.number().describe("New X position"),
            y: z.number().describe("New Y position")
        },
        async ({nodeId, x, y}) => {
            try {
                const result = await sendCommandToFigma("move_node", {nodeId, x, y});
                const typedResult = result as { name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Moved node "${typedResult.name}" to position (${x}, ${y})`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error moving node: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Clone Node Tool
    server.tool(
        "clone_node",
        "Clone an existing node in Figma",
        {
            nodeId: z.string().describe("The ID of the node to clone"),
            x: z.number().optional().describe("New X position for the clone"),
            y: z.number().optional().describe("New Y position for the clone")
        },
        async ({nodeId, x, y}) => {
            try {
                const result = await sendCommandToFigma("clone_node", {nodeId, x, y});
                const typedResult = result as { name: string, id: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Cloned node "${typedResult.name}" with new ID: ${typedResult.id}${x !== undefined && y !== undefined
                                ? ` at position (${x}, ${y})`
                                : ""}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error cloning node: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Resize Node Tool
    server.tool(
        "resize_node",
        "Resize a node in Figma",
        {
            nodeId: z.string().describe("The ID of the node to resize"),
            width: z.number().positive().describe("New width"),
            height: z.number().positive().describe("New height")
        },
        async ({nodeId, width, height}) => {
            try {
                const result = await sendCommandToFigma("resize_node", {
                    nodeId,
                    width,
                    height
                });
                const typedResult = result as { name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Resized node "${typedResult.name}" to width ${width} and height ${height}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error resizing node: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Delete Node Tool
    server.tool(
        "delete_node",
        "Delete a node from Figma",
        {
            nodeId: z.string().describe("The ID of the node to delete")
        },
        async ({nodeId}) => {
            try {
                await sendCommandToFigma("delete_node", {nodeId});
                return {
                    content: [
                        {
                            type: "text",
                            text: `Deleted node with ID: ${nodeId}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error deleting node: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Delete Multiple Nodes Tool
    server.tool(
        "delete_multiple_nodes",
        "Delete multiple nodes from Figma at once",
        {
            nodeIds: z.array(z.string()).describe("Array of node IDs to delete")
        },
        async ({nodeIds}) => {
            try {
                const result = await sendCommandToFigma("delete_multiple_nodes", {nodeIds});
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
                            text: `Error deleting multiple nodes: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Set Text Content Tool
    server.tool(
        "set_text_content",
        "Set the text content of an existing text node in Figma",
        {
            nodeId: z.string().describe("The ID of the text node to modify"),
            text: z.string().describe("New text content")
        },
        async ({nodeId, text}) => {
            try {
                const result = await sendCommandToFigma("set_text_content", {
                    nodeId,
                    text
                });
                const typedResult = result as { name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Updated text content of node "${typedResult.name}" to "${text}"`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting text content: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Set Corner Radius Tool
    server.tool(
        "set_corner_radius",
        "Set the corner radius of a node in Figma",
        {
            nodeId: z.string().describe("The ID of the node to modify"),
            radius: z.number().min(0).describe("Corner radius value"),
            corners: z
                .array(z.boolean())
                .length(4)
                .optional()
                .describe(
                    "Optional array of 4 booleans to specify which corners to round [topLeft, topRight, bottomRight, bottomLeft]"
                )
        },
        async ({nodeId, radius, corners}) => {
            try {
                const result = await sendCommandToFigma("set_corner_radius", {
                    nodeId,
                    radius,
                    corners: corners || [true, true, true, true]
                });
                const typedResult = result as { name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Set corner radius of node "${typedResult.name}" to ${radius}px`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting corner radius: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Set Multiple Text Contents Tool
    server.tool(
        "set_multiple_text_contents",
        "Set multiple text contents parallelly in a node",
        {
            nodeId: z
                .string()
                .describe("The ID of the node containing the text nodes to replace"),
            text: z
                .array(
                    z.object({
                        nodeId: z.string().describe("The ID of the text node"),
                        text: z.string().describe("The replacement text")
                    })
                )
                .describe("Array of text node IDs and their replacement texts")
        },
        async ({nodeId, text}) => {
            try {
                if (!text || text.length === 0) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: "No text provided"
                            }
                        ]
                    };
                }
    
                // Initial response to indicate we're starting the process
                const initialStatus = {
                    type: "text" as const,
                    text: `Starting text replacement for ${text.length} nodes. This will be processed in batches of 5...`
                };
    
                // Track overall progress
                let totalProcessed = 0;
                const totalToProcess = text.length;
    
                // Use the plugin's set_multiple_text_contents function with chunking
                const result = await sendCommandToFigma("set_multiple_text_contents", {
                    nodeId,
                    text
                });
    
                // Cast the result to a specific type to work with it safely
                interface TextReplaceResult {
                    success: boolean;
                    nodeId: string;
                    replacementsApplied?: number;
                    replacementsFailed?: number;
                    totalReplacements?: number;
                    completedInChunks?: number;
                    results?: Array<{
                        success: boolean;
                        nodeId: string;
                        error?: string;
                        originalText?: string;
                        translatedText?: string;
                    }>;
                }
    
                const typedResult = result as TextReplaceResult;
    
                // Format the results for display
                const success = typedResult.replacementsApplied && typedResult.replacementsApplied > 0;
                const progressText = `
          Text replacement completed:
          - ${typedResult.replacementsApplied || 0} of ${totalToProcess} successfully updated
          - ${typedResult.replacementsFailed || 0} failed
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
                            text: `Error setting multiple text contents: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Set Image Fill Tool
    server.tool(
        "set_image_fill",
        "Fill a node in Figma with an image from a local file path, a URL, or base64 data (replaces the node's existing fills)",
        {
            nodeId: z.string().describe("The ID of the node to fill"),
            imagePath: z
                .string()
                .optional()
                .describe(
                    "Absolute path to a local image file, read by the MCP server (preferred: keeps image bytes out of the model context)"
                ),
            imageUrl: z
                .string()
                .optional()
                .describe(
                    "Image URL, fetched by the MCP server (the Figma plugin cannot fetch arbitrary domains itself)"
                ),
            imageBase64: z
                .string()
                .optional()
                .describe(
                    "Base64-encoded image data, with or without a data: URI prefix (only when the image exists nowhere else)"
                ),
            scaleMode: z
                .enum(["FILL", "FIT", "CROP", "TILE"])
                .optional()
                .describe("How the image fills the node (default: FILL)")
        },
        async ({nodeId, imagePath, imageUrl, imageBase64, scaleMode}) => {
            try {
                const sources = [imagePath, imageUrl, imageBase64].filter(
                    (source) => source !== undefined && source !== ""
                );
                if (sources.length !== 1) {
                    throw new Error("Provide exactly one of imagePath, imageUrl or imageBase64");
                }
    
                let base64Data: string;
                if (imagePath) {
                    const imageBuffer = await readFile(SmpImageSourceValidator.validateImagePath(imagePath));
                    if (imageBuffer.byteLength === 0) {
                        throw new Error("imagePath must point to a non-empty image file");
                    }
                    if (imageBuffer.byteLength > SmpImageSourceValidator.MAX_IMAGE_BYTES) {
                        throw new Error("Image is too large to send over the relay (~9MB binary max); downscale it first");
                    }
                    base64Data = imageBuffer.toString("base64");
                }
                else if (imageUrl) {
                    const response = await fetch(SmpImageSourceValidator.validateImageUrl(imageUrl), {redirect: "error"});
                    if (!response.ok) {
                        throw new Error(`Failed to fetch image URL (HTTP ${response.status})`);
                    }
                    base64Data = (await SmpImageSourceValidator.readImageResponse(response)).toString("base64");
                }
                else if (imageBase64) {
                    base64Data = imageBase64.replace(/^data:[^;,]+;base64,/, "");
                }
                else {
                    throw new Error("Provide exactly one of imagePath, imageUrl or imageBase64");
                }
    
                if (base64Data.length > 12 * 1024 * 1024) {
                    throw new Error(
                        "Image is too large to send over the relay (~9MB binary max); downscale it first"
                    );
                }
    
                const result = await sendCommandToFigma("set_image_fill", {
                    nodeId,
                    imageBase64: base64Data,
                    scaleMode: scaleMode || "FILL"
                });
                const typedResult = result as {
                    name: string;
                    imageHash: string;
                    imageWidth?: number;
                    imageHeight?: number;
                };
                const sizeInfo = typedResult.imageWidth
                    ? ` (${typedResult.imageWidth}x${typedResult.imageHeight})`
                    : "";
                return {
                    content: [
                        {
                            type: "text",
                            text: `Set image fill of node "${typedResult.name}"${sizeInfo} with scale mode ${scaleMode || "FILL"
                            }, imageHash: ${typedResult.imageHash}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting image fill: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Rename Node Tool
    server.tool(
        "rename_node",
        "Rename a node in Figma",
        {
            nodeId: z.string().describe("The ID of the node to rename"),
            name: z.string().describe("The new name for the node")
        },
        async ({nodeId, name}) => {
            try {
                const result = await sendCommandToFigma("rename_node", {nodeId, name});
                const typedResult = result as { previousName: string; name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Renamed node from "${typedResult.previousName}" to "${typedResult.name}"`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error renaming node: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Create Section Tool
    server.tool(
        "create_section",
        "Create a section in Figma to group related content on the canvas",
        {
            x: z.number().describe("X position"),
            y: z.number().describe("Y position"),
            width: z.number().describe("Width of the section"),
            height: z.number().describe("Height of the section"),
            name: z.string().optional().describe("Optional name for the section")
        },
        async ({x, y, width, height, name}) => {
            try {
                const result = await sendCommandToFigma("create_section", {
                    x,
                    y,
                    width,
                    height,
                    name: name || "Section"
                });
                const typedResult = result as { name: string; id: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created section "${typedResult.name}" with ID: ${typedResult.id}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error creating section: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Set Parent Tool
    server.tool(
        "set_parent",
        "Move a node into a new parent node (e.g. a section, frame or group). Preserves the node's absolute position unless x/y are provided",
        {
            nodeId: z.string().describe("The ID of the node to move"),
            parentId: z
                .string()
                .describe("The ID of the new parent node (must support children, e.g. a section, frame or group)"),
            x: z.number().optional().describe("Optional X position relative to the new parent"),
            y: z.number().optional().describe("Optional Y position relative to the new parent"),
            index: z
                .number()
                .optional()
                .describe("Optional child index to insert at (default: appended as last child)")
        },
        async ({nodeId, parentId, x, y, index}) => {
            try {
                const result = await sendCommandToFigma("set_parent", {
                    nodeId,
                    parentId,
                    x,
                    y,
                    index
                });
                const typedResult = result as {
                    name: string;
                    parentName: string;
                    x?: number;
                    y?: number;
                };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Moved node "${typedResult.name}" into "${typedResult.parentName}" at (${typedResult.x}, ${typedResult.y})`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting parent: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );
}
