import {createServer} from "node:http";
import {WebSocket, WebSocketServer} from "ws";

// Store clients by channel
const channels = new Map<string, Set<WebSocket>>();
const allowedOrigins = new Set(["null", "http://localhost", "http://127.0.0.1"]);

function isAllowedOrigin(origin: string | undefined): boolean {
    if (!origin || allowedOrigins.has(origin)) return true;
    return /^https:\/\/(?:www\.)?figma\.com$/.test(origin);
}

function safeLogValue(value: unknown): string {
    return JSON.stringify(String(value)).slice(1, -1);
}

function handleConnection(ws: WebSocket) {
    console.log("New client connected");

    ws.send(JSON.stringify({
        type: "system",
        message: "Please join a channel to start chatting"
    }));

    ws.on("close", () => {
        console.log("Client disconnected");

        channels.forEach((clients, channelName) => {
            if (clients.has(ws)) {
                clients.delete(ws);

                clients.forEach((client) => {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify({
                            type: "system",
                            message: "A user has left the channel",
                            channel: channelName
                        }));
                    }
                });
            }
        });
    });

    ws.on("message", (message) => {
        try {
            const data = JSON.parse(message.toString());
            console.log(`Received ${safeLogValue(data.type)} message on channel ${safeLogValue(data.channel || "N/A")}`);
            if (data.message?.command) {
                console.log(`Command: ${data.message.command}, ID: ${data.id}`);
            }
            else if (data.message?.result) {
                console.log(`Response: ID: ${data.id}, Has Result: ${!!data.message.result}`);
            }

            if (data.type === "join") {
                const channelName = data.channel;
                if (!channelName || typeof channelName !== "string") {
                    ws.send(JSON.stringify({
                        type: "error",
                        message: "Channel name is required"
                    }));
                    return;
                }

                if (!channels.has(channelName)) {
                    channels.set(channelName, new Set());
                }

                const channelClients = channels.get(channelName)!;
                channelClients.add(ws);

                console.log(`\n✓ Client joined channel "${channelName}" (${channelClients.size} total clients)`);

                ws.send(JSON.stringify({
                    type: "system",
                    message: `Joined channel: ${channelName}`,
                    channel: channelName
                }));

                ws.send(JSON.stringify({
                    type: "system",
                    message: {
                        id: data.id,
                        result: "Connected to channel: " + channelName
                    },
                    channel: channelName
                }));

                channelClients.forEach((client) => {
                    if (client !== ws && client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify({
                            type: "system",
                            message: "A new user has joined the channel",
                            channel: channelName
                        }));
                    }
                });
                return;
            }

            if (data.type === "message") {
                const channelName = data.channel;
                if (!channelName || typeof channelName !== "string") {
                    ws.send(JSON.stringify({
                        type: "error",
                        message: "Channel name is required"
                    }));
                    return;
                }

                const channelClients = channels.get(channelName);
                if (!channelClients || !channelClients.has(ws)) {
                    ws.send(JSON.stringify({
                        type: "error",
                        message: "You must join the channel first"
                    }));
                    return;
                }

                let broadcastCount = 0;
                channelClients.forEach((client) => {
                    if (client !== ws && client.readyState === WebSocket.OPEN) {
                        broadcastCount++;
                        const broadcastMessage = {
                            type: "broadcast",
                            message: data.message,
                            sender: "peer",
                            channel: channelName
                        };
                        console.log(`Broadcasting message to peer #${broadcastCount}`);
                        client.send(JSON.stringify(broadcastMessage));
                    }
                });

                if (broadcastCount === 0) {
                    console.log(`⚠️  No other clients in channel "${channelName}" to receive message!`);
                }
                else {
                    console.log(`✓ Broadcast to ${broadcastCount} peer(s) in channel "${channelName}"`);
                }
            }

            if (data.type === "progress_update") {
                const channelName = data.channel;
                if (!channelName) {
                    return;
                }

                const channelClients = channels.get(channelName);
                if (!channelClients || !channelClients.has(ws)) {
                    return;
                }

                channelClients.forEach((client) => {
                    if (client !== ws && client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify(data));
                    }
                });
            }
        }
        catch (error) {
            console.error("Error handling message:", error);
        }
    });
}

const port = Number(process.env.PORT || 3055);
const server = createServer((req, res) => {
    const origin = req.headers.origin;
    if (isAllowedOrigin(origin)) res.setHeader("Access-Control-Allow-Origin", origin ?? "null");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

    if (req.method === "OPTIONS") {
        res.writeHead(204).end();
        return;
    }

    res.writeHead(200, {"Content-Type": "text/plain"}).end("WebSocket server running");
});

const websocketServer = new WebSocketServer({noServer: true});

server.on("upgrade", (request, socket, head) => {
    if (!isAllowedOrigin(request.headers.origin)) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        socket.destroy();
        return;
    }
    websocketServer.handleUpgrade(request, socket, head, (ws) => {
        websocketServer.emit("connection", ws, request);
    });
});

websocketServer.on("connection", handleConnection);

const host = process.env.HOST || "127.0.0.1";
server.listen(port, host, () => {
    console.log(`WebSocket server running on ${host}:${port}`);
});
