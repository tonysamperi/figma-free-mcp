import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
//
import type {SmpMcpToolDependencies} from "../smp-mcp-tool-dependencies.interface.js";

type SmpGetInstanceOverridesResult = {
    success: boolean;
    message: string;
    sourceInstanceId: string;
    mainComponentId: string;
    overridesCount: number;
};

type SmpSetInstanceOverridesResult = {
    success: boolean;
    message: string;
    totalCount?: number;
    results?: Array<{
        success: boolean;
        instanceId: string;
        instanceName: string;
        appliedCount?: number;
        message?: string;
    }>;
};

export function smpRegisterComponentTools(server: McpServer, dependencies: SmpMcpToolDependencies): void {
    const {sendCommandToFigma} = dependencies;

    // Get Local Components Tool
    server.tool(
        "get_local_components",
        "Get all local components from the Figma document",
        {},
        async () => {
            try {
                const result = await sendCommandToFigma("get_local_components");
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
                            text: `Error getting local components: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Create Component Instance Tool
    server.tool(
        "create_component_instance",
        "Create an instance of a component in Figma. For LOCAL components (from get_local_components), use componentId with the id field. For published LIBRARY components, use componentKey with the publishedKey field.",
        {
            componentId: z.string().optional().describe("ID of a local component (use the id field from get_local_components result). Use this for unpublished/local components."),
            componentKey: z.string().optional().describe("Key of a published library component to instantiate (use the publishedKey field from get_local_components result). Only works for published components."),
            x: z.number().describe("X position"),
            y: z.number().describe("Y position"),
            parentId: z.string().optional().describe("Optional parent node ID to place the instance into")
        },
        async ({componentId, componentKey, x, y, parentId}) => {
            try {
                const result = await sendCommandToFigma("create_component_instance", {
                    componentId,
                    componentKey,
                    x,
                    y,
                    parentId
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
                            text: `Error creating component instance: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Create Component From Node Tool
    server.tool(
        "create_component_from_node",
        "Create a component from an existing node in Figma",
        {
            nodeId: z.string().describe("ID of the node to convert into a component")
        },
        async ({nodeId}) => {
            try {
                const result = await sendCommandToFigma("create_component_from_node", {nodeId});
                const typedResult = result as { id: string; name: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created component "${typedResult.name}" with ID: ${typedResult.id}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error creating component from node: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Swap Instance Component Tool
    server.tool(
        "swap_instance_component",
        "Swap a Figma component instance to another local component",
        {
            instanceNodeId: z.string().describe("ID of the component instance to update"),
            componentId: z.string().describe("ID of the local component to swap to")
        },
        async ({instanceNodeId, componentId}) => {
            try {
                const result = await sendCommandToFigma("swap_instance_component", {
                    instanceNodeId,
                    componentId
                });
                const typedResult = result as {
                    instanceName: string;
                    componentName: string;
                    instanceId: string;
                    componentId: string;
                };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Swapped instance "${typedResult.instanceName}" to component "${typedResult.componentName}"`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error swapping instance component: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Copy Instance Overrides Tool
    server.tool(
        "get_instance_overrides",
        "Get all override properties from a selected component instance. These overrides can be applied to other instances, which will swap them to match the source component.",
        {
            nodeId: z.string().optional().describe("Optional ID of the component instance to get overrides from. If not provided, currently selected instance will be used.")
        },
        async ({nodeId}) => {
            try {
                const result = await sendCommandToFigma("get_instance_overrides", {
                    instanceNodeId: nodeId || null
                });
                const typedResult = result as SmpGetInstanceOverridesResult;
    
                return {
                    content: [
                        {
                            type: "text",
                            text: typedResult.success
                                ? `Successfully got instance overrides: ${typedResult.message}`
                                : `Failed to get instance overrides: ${typedResult.message}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error copying instance overrides: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Set Instance Overrides Tool
    server.tool(
        "set_instance_overrides",
        "Apply previously copied overrides to selected component instances. Target instances will be swapped to the source component and all copied override properties will be applied.",
        {
            sourceInstanceId: z.string().describe("ID of the source component instance"),
            targetNodeIds: z.array(z.string()).describe("Array of target instance IDs. Currently selected instances will be used.")
        },
        async ({sourceInstanceId, targetNodeIds}) => {
            try {
                const result = await sendCommandToFigma("set_instance_overrides", {
                    sourceInstanceId: sourceInstanceId,
                    targetNodeIds: targetNodeIds || []
                });
                const typedResult = result as SmpSetInstanceOverridesResult;
    
                if (typedResult.success) {
                    const successCount = typedResult.results?.filter(r => r.success).length || 0;
                    return {
                        content: [
                            {
                                type: "text",
                                text: `Successfully applied ${typedResult.totalCount || 0} overrides to ${successCount} instances.`
                            }
                        ]
                    };
                }
                else {
                    return {
                        content: [
                            {
                                type: "text",
                                text: `Failed to set instance overrides: ${typedResult.message}`
                            }
                        ]
                    };
                }
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting instance overrides: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );
}
