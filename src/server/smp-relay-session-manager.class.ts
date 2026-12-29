import {randomUUID} from "node:crypto";
import WebSocket from "ws";
//
import {SmpAccess} from "../shared/smp-access.namespace.js";

type SmpRelaySession = {
    agent: WebSocket;
    clientName: string;
    documentId: string;
    documentName: string;
    id: string;
    plugin: WebSocket;
    role: SmpAccess.Role;
};

export class SmpRelaySessionManager {
    // ───────────────────────────────
    // 🟥 PRIVATE INSTANCE FIELDS
    // ───────────────────────────────
    private readonly _sessions = new Map<string, SmpRelaySession>();

    // ───────────────────────────────
    // 🟩 PUBLIC INSTANCE METHODS
    // ───────────────────────────────
    create(agent: WebSocket, plugin: WebSocket, documentId: string, documentName: string, clientName: string): SmpRelaySession {
        const role = [...this._sessions.values()].some(session =>
            session.documentId === documentId && session.role === SmpAccess.ROLES.READ_WRITE
        ) ? SmpAccess.ROLES.READ_ONLY : SmpAccess.ROLES.READ_WRITE;
        const session = {agent, clientName, documentId, documentName, id: randomUUID(), plugin, role};
        this._sessions.set(session.id, session);
        return session;
    }

    get(sessionId: string): SmpRelaySession | undefined {
        return this._sessions.get(sessionId);
    }

    list(documentId: string): SmpRelaySession[] {
        return [...this._sessions.values()].filter(session => session.documentId === documentId);
    }

    remove(sessionId: string): SmpRelaySession | undefined {
        const session = this._sessions.get(sessionId);
        this._sessions.delete(sessionId);
        return session;
    }

    removeConnection(connection: WebSocket): SmpRelaySession[] {
        return [...this._sessions.values()].filter(session => {
            if (session.agent !== connection && session.plugin !== connection) return false;
            this._sessions.delete(session.id);
            return true;
        });
    }

    setRole(sessionId: string, role: SmpAccess.Role): SmpRelaySession[] {
        const target = this._sessions.get(sessionId);
        if (!target) return [];
        if (role === SmpAccess.ROLES.READ_WRITE) {
            this.list(target.documentId).forEach(session => {
                session.role = session.id === target.id ? role : SmpAccess.ROLES.READ_ONLY;
            });
        }
        else {
            target.role = role;
        }
        return this.list(target.documentId);
    }
}