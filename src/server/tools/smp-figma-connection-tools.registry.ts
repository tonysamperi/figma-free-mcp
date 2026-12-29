import type {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {z} from "zod";
//
import type {SmpMcpToolDependencies} from "../smp-mcp-tool-dependencies.interface.js";

export function smpRegisterConnectionTools(server: McpServer, dependencies: SmpMcpToolDependencies): void {
    const {requestAccess} = dependencies;

    server.tool(
        "request_access",
        "Request access to the connected Figma document. The request must be approved in the plugin.",
        {
            clientName: z.string().trim().min(1).optional().describe("Optional display name shown in the Figma plugin")
        },
        async ({clientName}) => {
            try {
                const session = await requestAccess(clientName);
                return {
                    content: [
                        {
                            type: "text",
                            text: `Access approved for ${session.documentName} with role ${session.role}.`
                        }
                    ]
                };
            }
            catch (error) {
                return {
                    content: [
                        {
                            type: "text",
                            text: `Access request failed: ${error instanceof Error ? error.message : String(error)
                            }`
                        }
                    ]
                };
            }
        }
    );
}
