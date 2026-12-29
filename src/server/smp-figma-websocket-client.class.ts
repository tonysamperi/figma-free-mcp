import WebSocket from "ws";
import {v4 as uuidv4} from "uuid";
//
import {SmpAccess} from "../shared/smp-access.namespace.js";
import {SmpCommandAccess} from "../shared/smp-command-access.class.js";
import type {SmpFigmaCommand} from "./smp-figma-command.const.js";

type SmpPendingRequest = {
    reject: (reason: unknown) => void;
    resolve: (value: unknown) => void;
    timeout: ReturnType<typeof setTimeout>;
};

type SmpAccessSession = {documentId: string; documentName: string; role: SmpAccess.Role; sessionId: string};
type SmpPendingAccess = {reject: (reason: unknown) => void; resolve: (value: SmpAccessSession) => void; timeout: ReturnType<typeof setTimeout>};

export class SmpFigmaWebsocketClient {
    // ───────────────────────────────
    // 🟥 PRIVATE INSTANCE FIELDS
    // ───────────────────────────────
    private _connection: WebSocket | null = null;
    private _isRequestingAccess = false;
    private readonly _pendingAccessRequests = new Map<string, SmpPendingAccess>();
    private readonly _pendingRequests = new Map<string, SmpPendingRequest>();
    private _role: SmpAccess.Role | null = null;
    private _sessionId: string | null = null;

    // ───────────────────────────────
    // 🟩 PUBLIC CONSTRUCTOR
    // ───────────────────────────────
    constructor(
        private readonly _url: string,
        private readonly _log: (message: string) => void,
        private readonly _clientName: string
    ) {}

    // ───────────────────────────────
    // 🟩 PUBLIC INSTANCE METHODS
    // ───────────────────────────────
    connect(): void {
        if (this._connection?.readyState === WebSocket.OPEN || this._connection?.readyState === WebSocket.CONNECTING) {
            return;
        }

        const connection = new WebSocket(this._url);
        this._connection = connection;
        connection.on("open", () => this._handleOpen());
        connection.on("message", data => this._handleMessage(data.toString()));
        connection.on("error", error => this._log(`Socket error: ${error.message}`));
        connection.on("close", () => this._handleClose(connection));
    }

    async requestAccess(clientName = this._clientName, timeoutMs = 120_000): Promise<SmpAccessSession> {
        if (this._sessionId || this._isRequestingAccess) throw new Error("This MCP process already has an active or pending Figma session");
        this._isRequestingAccess = true;
        try {
            await this._waitForConnection(timeoutMs);
            const requestId = uuidv4();
            return await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => this._rejectAccess(requestId, new Error("Figma access request timed out")), timeoutMs);
                this._pendingAccessRequests.set(requestId, {resolve, reject, timeout});
                this._connection?.send(JSON.stringify({type: "access_request", requestId, clientName}));
            });
        }
        finally {
            this._isRequestingAccess = false;
        }
    }

    send(command: SmpFigmaCommand, params: Record<string, unknown> = {}, timeoutMs = 30000): Promise<unknown> {
        if (!this._connection || this._connection.readyState !== WebSocket.OPEN) {
            this.connect();
            return Promise.reject(new Error("Not connected to Figma. Attempting to connect..."));
        }

        if (!this._sessionId || !this._role) return Promise.reject(new Error("Request Figma access before sending commands"));
        if (!SmpCommandAccess.isAllowed(command, this._role)) return Promise.reject(new Error("This session is read-only"));
        const id = uuidv4();
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                this._rejectRequest(id, new Error("Request to Figma timed out"));
            }, timeoutMs);
            this._pendingRequests.set(id, {resolve, reject, timeout});
            this._connection?.send(JSON.stringify({
                type: "session_command",
                sessionId: this._sessionId,
                id,
                message: {id, command, params: {...params, commandId: id}}
            }), error => {
                if (!error) return;
                this._rejectRequest(id, error);
            });
        });
    }

    // ───────────────────────────────
    // 🟥 PRIVATE INSTANCE METHODS
    // ───────────────────────────────
    private _handleAccessResponse(envelope: Record<string, unknown>): boolean {
        const requestId = typeof envelope.requestId === "string" ? envelope.requestId : "";
        if (envelope.type === "access_denied") {
            this._rejectAccess(requestId, new Error(String(envelope.message ?? "Figma access was denied")));
            return true;
        }
        if (envelope.type !== "access_granted") return false;
        const pending = this._pendingAccessRequests.get(requestId);
        if (!pending || typeof envelope.sessionId !== "string" || typeof envelope.documentId !== "string" || typeof envelope.documentName !== "string") return true;
        if (envelope.role !== SmpAccess.ROLES.READ_ONLY && envelope.role !== SmpAccess.ROLES.READ_WRITE) return true;
        clearTimeout(pending.timeout);
        this._pendingAccessRequests.delete(requestId);
        this._sessionId = envelope.sessionId;
        this._role = envelope.role;
        pending.resolve({
            sessionId: envelope.sessionId,
            documentId: envelope.documentId,
            documentName: envelope.documentName,
            role: envelope.role
        });
        return true;
    }

    private _handleClose(connection: WebSocket): void {
        if (this._connection !== connection) return;
        this._connection = null;
        this._sessionId = null;
        this._role = null;
        for (const requestId of this._pendingAccessRequests.keys()) {
            this._rejectAccess(requestId, new Error("Relay connection closed"));
        }
        for (const id of this._pendingRequests.keys()) this._rejectRequest(id, new Error("Connection closed"));
        setTimeout(() => this.connect(), 2000);
    }

    private _handleCommandResponse(envelope: Record<string, unknown>): void {
        if (envelope.type !== "session_response" || !this._isRecord(envelope.message)) return;
        const response = envelope.message;
        if (typeof response.id !== "string") return;
        const request = this._pendingRequests.get(response.id);
        if (!request) return;
        clearTimeout(request.timeout);
        this._pendingRequests.delete(response.id);
        if (response.error !== undefined) request.reject(new Error(String(response.error)));
        else request.resolve(response.result);
    }

    private _handleMessage(rawMessage: string): void {
        let envelope: Record<string, unknown>;
        try {
            const parsed: unknown = JSON.parse(rawMessage);
            if (!this._isRecord(parsed)) return;
            envelope = parsed;
        }
        catch (error) {
            this._log(`Error parsing message: ${error instanceof Error ? error.message : String(error)}`);
            return;
        }
        if (this._handleSessionEvent(envelope) || this._handleAccessResponse(envelope)) return;
        this._handleCommandResponse(envelope);
    }

    private _handleOpen(): void {
        this._connection?.send(JSON.stringify({type: "register_agent", clientName: this._clientName}));
    }

    private _handleSessionEvent(envelope: Record<string, unknown>): boolean {
        if (envelope.type === "session_role_updated" && envelope.sessionId === this._sessionId) {
            if (envelope.role === SmpAccess.ROLES.READ_ONLY || envelope.role === SmpAccess.ROLES.READ_WRITE) this._role = envelope.role;
            return true;
        }
        if (envelope.type === "session_revoked" && envelope.sessionId === this._sessionId) {
            this._sessionId = null;
            this._role = null;
            for (const id of this._pendingRequests.keys()) this._rejectRequest(id, new Error(String(envelope.message ?? "Figma access was revoked")));
            return true;
        }
        if (envelope.type !== "session_progress") return false;
        this._log("Figma command progress received");
        return true;
    }

    private _isRecord(value: unknown): value is Record<string, unknown> {
        return typeof value === "object" && value !== null && !Array.isArray(value);
    }

    private _rejectAccess(requestId: string, error: Error): void {
        const request = this._pendingAccessRequests.get(requestId);
        if (!request) return;
        clearTimeout(request.timeout);
        this._pendingAccessRequests.delete(requestId);
        request.reject(error);
    }

    private _rejectRequest(id: string, error: Error): void {
        const request = this._pendingRequests.get(id);
        if (!request) return;
        clearTimeout(request.timeout);
        this._pendingRequests.delete(id);
        request.reject(error);
    }

    private _waitForConnection(timeoutMs: number): Promise<void> {
        if (this._connection?.readyState === WebSocket.OPEN) return Promise.resolve();
        this.connect();
        const connection = this._connection;
        if (!connection) return Promise.reject(new Error("Could not connect to the relay"));
        return new Promise((resolve, reject) => {
            let timeout: ReturnType<typeof setTimeout>;
            const cleanup = () => {
                clearTimeout(timeout);
                connection.off("open", onOpen);
                connection.off("error", onError);
                connection.off("close", onClose);
            };
            const onOpen = () => {
                cleanup();
                resolve();
            };
            const onError = (error: Error) => {
                cleanup();
                reject(error);
            };
            const onClose = () => {
                cleanup();
                reject(new Error("Relay connection closed before it was ready"));
            };
            timeout = setTimeout(() => {
                cleanup();
                reject(new Error("Timed out waiting for the relay connection"));
            }, timeoutMs);
            connection.once("open", onOpen);
            connection.once("error", onError);
            connection.once("close", onClose);
        });
    }
}
