import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
//
import type {SmpMcpToolDependencies} from "../smp-mcp-tool-dependencies.interface.js";

export function smpRegisterPrototypeTools(server: McpServer, dependencies: SmpMcpToolDependencies): void {
    const {sendCommandToFigma} = dependencies;

    // A tool to get Figma Prototyping Reactions from multiple nodes
    server.tool(
        "get_reactions",
        "Get Figma Prototyping Reactions from multiple nodes. CRITICAL: The output MUST be processed using the 'reaction_to_connector_strategy' prompt IMMEDIATELY to generate parameters for connector lines via the 'create_connections' tool.",
        {
            nodeIds: z.array(z.string()).describe("Array of node IDs to get reactions from")
        },
        async ({nodeIds}) => {
            try {
                const result = await sendCommandToFigma("get_reactions", {nodeIds});
                return {
                    content: [
                        {
                            type: "text",
                            text: JSON.stringify(result)
                        },
                        {
                            type: "text",
                            text: "IMPORTANT: You MUST now use the reaction data above and follow the `reaction_to_connector_strategy` prompt to prepare the parameters for the `create_connections` tool call. This is a required next step."
                        }
                    ],
                    followUp: {
                        type: "prompt",
                        prompt: "reaction_to_connector_strategy"
                    }
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error getting reactions: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );

    // Create Connectors Tool
    server.tool(
        "set_default_connector",
        "Set a copied connector node as the default connector",
        {
            connectorId: z.string().optional().describe("The ID of the connector node to set as default")
        },
        async ({connectorId}) => {
            try {
                const result = await sendCommandToFigma("set_default_connector", {
                    connectorId
                });
    
                return {
                    content: [
                        {
                            type: "text",
                            text: `Default connector set: ${JSON.stringify(result)}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting default connector: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Connect Nodes Tool
    server.tool(
        "create_connections",
        "Create connections between nodes using the default connector style",
        {
            connections: z.array(z.object({
                startNodeId: z.string().describe("ID of the starting node"),
                endNodeId: z.string().describe("ID of the ending node"),
                text: z.string().optional().describe("Optional text to display on the connector")
            })).describe("Array of node connections to create")
        },
        async ({connections}) => {
            try {
                if (!connections || connections.length === 0) {
                    return {
                        content: [
                            {
                                type: "text",
                                text: "No connections provided"
                            }
                        ]
                    };
                }
    
                const result = await sendCommandToFigma("create_connections", {
                    connections
                });
    
                return {
                    content: [
                        {
                            type: "text",
                            text: `Created ${connections.length} connections: ${JSON.stringify(result)}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error creating connections: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Set Focus Tool
    server.tool(
        "set_focus",
        "Set focus on a specific node in Figma by selecting it and scrolling viewport to it",
        {
            nodeId: z.string().describe("The ID of the node to focus on")
        },
        async ({nodeId}) => {
            try {
                const result = await sendCommandToFigma("set_focus", {nodeId});
                const typedResult = result as { name: string; id: string };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Focused on node "${typedResult.name}" (ID: ${typedResult.id})`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting focus: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );

    // Set Selections Tool
    server.tool(
        "set_selections",
        "Set selection to multiple nodes in Figma and scroll viewport to show them",
        {
            nodeIds: z.array(z.string()).describe("Array of node IDs to select")
        },
        async ({nodeIds}) => {
            try {
                const result = await sendCommandToFigma("set_selections", {nodeIds});
                const typedResult = result as { selectedNodes: Array<{ name: string; id: string }>; count: number };
                return {
                    content: [
                        {
                            type: "text",
                            text: `Selected ${typedResult.count} nodes: ${typedResult.selectedNodes.map(node => `"${node.name}" (${node.id})`).join(", ")}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error setting selections: ${error instanceof Error ? error.message : String(error)}`
                        }
                    ]
                };
            }
        }
    );
}
