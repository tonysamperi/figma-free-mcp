import WebSocket from "ws";
import {v4 as uuidv4} from "uuid";
//
import type {SmpFigmaCommand} from "./smp-figma-command.const.js";

type SmpPendingRequest = {
    reject: (reason: unknown) => void;
    resolve: (value: unknown) => void;
    timeout: ReturnType<typeof setTimeout>;
};

type SmpFigmaRequest = {
    channel: string;
    id: string;
    message: {
        command: SmpFigmaCommand;
        id: string;
        params: Record<string, unknown> & {commandId: string};
    };
    type: "join" | "message";
};

export class SmpFigmaWebsocketClient {
    private _channel: string | null = null;
    private _channelReady = false;
    private _connection: WebSocket | null = null;
    private _reconnectingChannel: Promise<void> | null = null;
    private readonly _pendingRequests = new Map<string, SmpPendingRequest>();

    constructor(private readonly _url: string, private readonly _log: (message: string) => void) {}

    connect(): void {
        if (this._connection?.readyState === WebSocket.OPEN) {
            return;
        }

        const connection = new WebSocket(this._url);
        this._connection = connection;
        connection.on("open", () => this._handleOpen());
        connection.on("message", data => this._handleMessage(data.toString()));
        connection.on("error", error => this._log(`Socket error: ${error.message}`));
        connection.on("close", () => this._handleClose(connection));
    }

    joinChannel(channel: string): Promise<void> {
        return this.send("join", {channel}).then(() => {
            this._channel = channel;
            this._channelReady = true;
        });
    }

    send(command: SmpFigmaCommand, params: Record<string, unknown> = {}, timeoutMs = 30000): Promise<unknown> {
        if (!this._connection || this._connection.readyState !== WebSocket.OPEN) {
            this.connect();
            return Promise.reject(new Error("Not connected to Figma. Attempting to connect..."));
        }

        if (command !== "join" && !this._channel) {
            return Promise.reject(new Error("Must join a channel before sending commands"));
        }

        if (command !== "join" && !this._channelReady) {
            return this._reconnectingChannel
                ? this._reconnectingChannel.then(() => this.send(command, params, timeoutMs))
                : Promise.reject(new Error("Channel connection is not ready"));
        }

        const id = uuidv4();
        const channel = command === "join" ? params.channel : this._channel;
        if (typeof channel !== "string") return Promise.reject(new Error("A channel name is required"));

        const request: SmpFigmaRequest = {
            id,
            type: command === "join" ? "join" : "message",
            channel,
            message: {id, command, params: {...params, commandId: id}}
        };

        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                if (!this._pendingRequests.has(id)) return;
                this._pendingRequests.delete(id);
                reject(new Error("Request to Figma timed out"));
            }, timeoutMs);
            this._pendingRequests.set(id, {resolve, reject, timeout});
            this._connection?.send(JSON.stringify(request), error => {
                if (!error) return;
                this._rejectRequest(id, error);
            });
        });
    }

    private _handleClose(connection: WebSocket): void {
        if (this._connection !== connection) return;
        this._connection = null;
        this._channelReady = false;
        for (const id of this._pendingRequests.keys()) this._rejectRequest(id, new Error("Connection closed"));
        setTimeout(() => this.connect(), 2000);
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

        if (envelope.type === "progress_update") return;
        const response = envelope.message;
        if (!this._isRecord(response) || typeof response.id !== "string" || !this._pendingRequests.has(response.id)) return;
        const request = this._pendingRequests.get(response.id);
        if (!request) return;
        clearTimeout(request.timeout);
        this._pendingRequests.delete(response.id);
        if (response.error !== undefined) request.reject(new Error(String(response.error)));
        else request.resolve(response.result);
    }

    private _handleOpen(): void {
        this._channelReady = !this._channel;
        if (!this._channel) return;
        const channel = this._channel;
        this._channelReady = false;
        this._reconnectingChannel = this.joinChannel(channel).finally(() => {
            this._reconnectingChannel = null;
        });
    }

    private _isRecord(value: unknown): value is Record<string, unknown> {
        return typeof value === "object" && value !== null && !Array.isArray(value);
    }

    private _rejectRequest(id: string, error: Error): void {
        const request = this._pendingRequests.get(id);
        if (!request) return;
        clearTimeout(request.timeout);
        this._pendingRequests.delete(id);
        request.reject(error);
    }
}
