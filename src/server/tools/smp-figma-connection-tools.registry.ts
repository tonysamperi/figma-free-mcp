import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
//
import type {SmpMcpToolDependencies} from "../smp-mcp-tool-dependencies.interface.js";

export function smpRegisterConnectionTools(server: McpServer, dependencies: SmpMcpToolDependencies): void {
    const {joinChannel} = dependencies;

    // Update the join_channel tool
    server.tool(
        "join_channel",
        "Join a specific channel to communicate with Figma",
        {
            channel: z.string().describe("The name of the channel to join").default("")
        },
        async ({channel}) => {
            try {
                if (!channel) {
                    // If no channel provided, ask the user for input
                    return {
                        content: [
                            {
                                type: "text",
                                text: "Please provide a channel name to join:"
                            }
                        ],
                        followUp: {
                            tool: "join_channel",
                            description: "Join the specified channel"
                        }
                    };
                }
    
                await joinChannel(channel);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Successfully joined channel: ${channel}`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Error joining channel: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );
}
