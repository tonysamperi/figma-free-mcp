import {createServer} from "node:http";
import {WebSocket, WebSocketServer} from "ws";
//
import {SmpAccess} from "./shared/smp-access.namespace.js";
import {SmpCommandAccess} from "./shared/smp-command-access.class.js";
import {SmpRelaySessionManager} from "./server/smp-relay-session-manager.class.js";

type SmpPluginConnection = {documentId: string; documentName: string};
type SmpPendingAccessRequest = {agent: WebSocket; clientName: string; timeout: ReturnType<typeof setTimeout>};

const SMP_ACCESS_REQUEST_TIMEOUT_MS = 120_000;
const agents = new Map<WebSocket, string>();
const allowedOrigins = new Set(["null", "http://localhost", "http://127.0.0.1"]);
const pendingAccessRequests = new Map<string, SmpPendingAccessRequest>();
const plugins = new Map<WebSocket, SmpPluginConnection>();
const sessions = new SmpRelaySessionManager();

function isAllowedOrigin(origin: string | undefined): boolean {
    if (!origin || allowedOrigins.has(origin)) return true;
    return /^https:\/\/(?:www\.)?figma\.com$/.test(origin);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function send(ws: WebSocket, payload: Record<string, unknown>): void {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function getSessionDetails(documentId: string): Array<Record<string, unknown>> {
    return sessions.list(documentId).map(({clientName, documentName, id, role}) => ({clientName, documentName, id, role}));
}

function updatePluginSessions(documentId: string): void {
    const payload = {type: "sessions_updated", sessions: getSessionDetails(documentId)};
    plugins.forEach((plugin, ws) => plugin.documentId === documentId && send(ws, payload));
}

function resolvePendingRequest(requestId: string, message: string): void {
    const pending = pendingAccessRequests.get(requestId);
    if (!pending) return;
    clearTimeout(pending.timeout);
    pendingAccessRequests.delete(requestId);
    send(pending.agent, {type: "access_denied", requestId, message});
    plugins.forEach((_plugin, ws) => send(ws, {type: "access_resolved", requestId}));
}

function registerPlugin(ws: WebSocket, data: Record<string, unknown>): void {
    if (typeof data.documentId !== "string" || typeof data.documentName !== "string") {
        send(ws, {type: "relay_error", message: "A document ID and name are required"});
        return;
    }
    const plugin = {documentId: data.documentId, documentName: data.documentName};
    plugins.set(ws, plugin);
    send(ws, {type: "plugin_registered", documentId: plugin.documentId, documentName: plugin.documentName});
    updatePluginSessions(plugin.documentId);
    pendingAccessRequests.forEach((pending, requestId) =>
        send(ws, {type: "access_request", requestId, clientName: pending.clientName})
    );
}

function requestAccess(ws: WebSocket, data: Record<string, unknown>): void {
    const requestId = data.requestId;
    const clientName = data.clientName;
    if (!agents.has(ws) || typeof requestId !== "string" || typeof clientName !== "string" || !clientName.trim()) {
        send(ws, {type: "access_denied", requestId, message: "A registered client and display name are required"});
        return;
    }
    if (![...plugins.values()].length) {
        send(ws, {type: "access_denied", requestId, message: "No Figma plugin is connected to the relay"});
        return;
    }
    if (pendingAccessRequests.has(requestId)) return;
    const timeout = setTimeout(() => resolvePendingRequest(requestId, "The access request expired"), SMP_ACCESS_REQUEST_TIMEOUT_MS);
    pendingAccessRequests.set(requestId, {agent: ws, clientName: clientName.trim(), timeout});
    plugins.forEach((_plugin, pluginWs) => send(pluginWs, {type: "access_request", requestId, clientName: clientName.trim()}));
    send(ws, {type: "access_pending", requestId});
}

function decideAccess(ws: WebSocket, data: Record<string, unknown>): void {
    const requestId = data.requestId;
    if (typeof requestId !== "string" || !plugins.has(ws)) return;
    const pending = pendingAccessRequests.get(requestId);
    const plugin = plugins.get(ws);
    if (!pending || !plugin) return;
    clearTimeout(pending.timeout);
    pendingAccessRequests.delete(requestId);
    if (data.approved !== true) {
        send(pending.agent, {type: "access_denied", requestId, message: `${plugin.documentName} declined the access request`});
    }
    else {
        const session = sessions.create(pending.agent, ws, plugin.documentId, plugin.documentName, pending.clientName);
        send(pending.agent, {
            type: "access_granted",
            requestId,
            sessionId: session.id,
            documentId: session.documentId,
            documentName: session.documentName,
            role: session.role
        });
        updatePluginSessions(plugin.documentId);
    }
    plugins.forEach((_plugin, pluginWs) => send(pluginWs, {type: "access_resolved", requestId}));
}

function sendSessionError(ws: WebSocket, sessionId: string, requestId: string, message: string): void {
    send(ws, {type: "session_response", sessionId, id: requestId, message: {id: requestId, error: message}});
}

function routeSessionCommand(ws: WebSocket, data: Record<string, unknown>): void {
    const sessionId = data.sessionId;
    const requestId = data.id;
    const message = data.message;
    if (typeof sessionId !== "string" || typeof requestId !== "string" || !isRecord(message)) return;
    const session = sessions.get(sessionId);
    if (!session || session.agent !== ws) return sendSessionError(ws, sessionId, requestId, "Access session is no longer active");
    if (typeof message.command !== "string") return sendSessionError(ws, sessionId, requestId, "A Figma command is required");
    if (!SmpCommandAccess.isAllowed(message.command, session.role)) {
        return sendSessionError(ws, sessionId, requestId, "This session is read-only");
    }
    send(session.plugin, {type: "session_command", sessionId, id: requestId, role: session.role, message});
}

function routeSessionResponse(ws: WebSocket, data: Record<string, unknown>): void {
    const sessionId = data.sessionId;
    const session = typeof sessionId === "string" ? sessions.get(sessionId) : undefined;
    if (!session || session.plugin !== ws || session.agent.readyState !== WebSocket.OPEN) return;
    send(session.agent, data);
}

function updateSessionRole(ws: WebSocket, data: Record<string, unknown>): void {
    const plugin = plugins.get(ws);
    if (typeof data.sessionId !== "string" || !plugin) return;
    const session = sessions.get(data.sessionId);
    if (!session || session.documentId !== plugin.documentId) return;
    const role = data.role;
    if (role !== SmpAccess.ROLES.READ_ONLY && role !== SmpAccess.ROLES.READ_WRITE) return;
    const updatedSessions = sessions.setRole(session.id, role);
    updatedSessions.forEach(updated => send(updated.agent, {type: "session_role_updated", sessionId: updated.id, role: updated.role}));
    updatePluginSessions(session.documentId);
}

function revokeSession(ws: WebSocket, data: Record<string, unknown>): void {
    const plugin = plugins.get(ws);
    if (typeof data.sessionId !== "string" || !plugin) return;
    const session = sessions.get(data.sessionId);
    if (!session || session.documentId !== plugin.documentId) return;
    sessions.remove(session.id);
    send(session.agent, {type: "session_revoked", sessionId: session.id, message: "Access was revoked in the Figma plugin"});
    updatePluginSessions(session.documentId);
}

function handleMessage(ws: WebSocket, rawMessage: string): void {
    try {
        const data: unknown = JSON.parse(rawMessage);
        if (!isRecord(data) || typeof data.type !== "string") return;
        const handlers = new Map<string, () => void>([
            ["register_agent", () => {
                const clientName = typeof data.clientName === "string" ? data.clientName.trim() : "MCP client";
                agents.set(ws, clientName || "MCP client");
                send(ws, {type: "agent_registered"});
            }],
            ["register_plugin", () => registerPlugin(ws, data)],
            ["access_request", () => requestAccess(ws, data)],
            ["access_decision", () => decideAccess(ws, data)],
            ["session_command", () => routeSessionCommand(ws, data)],
            ["session_response", () => routeSessionResponse(ws, data)],
            ["session_progress", () => routeSessionResponse(ws, data)],
            ["set_session_role", () => updateSessionRole(ws, data)],
            ["revoke_session", () => revokeSession(ws, data)],
            ["list_sessions", () => {
                const plugin = plugins.get(ws);
                if (plugin) send(ws, {type: "sessions_updated", sessions: getSessionDetails(plugin.documentId)});
            }]
        ]);
        handlers.get(data.type)?.();
    }
    catch (error) {
        console.error("Error handling message:", error);
    }
}

function removeConnection(ws: WebSocket): void {
    agents.delete(ws);
    const plugin = plugins.get(ws);
    plugins.delete(ws);
    pendingAccessRequests.forEach((pending, requestId) => {
        if (pending.agent !== ws) return;
        clearTimeout(pending.timeout);
        pendingAccessRequests.delete(requestId);
        plugins.forEach((_plugin, pluginWs) => send(pluginWs, {type: "access_resolved", requestId}));
    });
    const removedSessions = sessions.removeConnection(ws);
    removedSessions.forEach(session => {
        if (session.agent !== ws) send(session.agent, {type: "session_revoked", sessionId: session.id, message: "The Figma plugin disconnected"});
    });
    new Set(removedSessions.map(session => session.documentId)).forEach(updatePluginSessions);
    if (plugin && !removedSessions.length) updatePluginSessions(plugin.documentId);
}

function handleConnection(ws: WebSocket): void {
    ws.on("message", message => handleMessage(ws, message.toString()));
    ws.on("close", () => removeConnection(ws));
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
