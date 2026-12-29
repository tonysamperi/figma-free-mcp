import assert from "node:assert/strict";
import {describe, it} from "node:test";
import WebSocket from "ws";
//
import {SmpAccess} from "../shared/smp-access.namespace.js";
import {SmpRelaySessionManager} from "./smp-relay-session-manager.class.js";

const socket = (): WebSocket => ({} as WebSocket);

describe("SmpRelaySessionManager", () => {
    it("grants write access to only the first session for a document", () => {
        const manager = new SmpRelaySessionManager();
        const first = manager.create(socket(), socket(), "doc-1", "Design", "Claude");
        const second = manager.create(socket(), socket(), "doc-1", "Design", "Cursor");

        assert.equal(first.role, SmpAccess.ROLES.READ_WRITE);
        assert.equal(second.role, SmpAccess.ROLES.READ_ONLY);
    });

    it("moves write access atomically when another session is promoted", () => {
        const manager = new SmpRelaySessionManager();
        const first = manager.create(socket(), socket(), "doc-1", "Design", "Claude");
        const second = manager.create(socket(), socket(), "doc-1", "Design", "Cursor");
        const sessions = manager.setRole(second.id, SmpAccess.ROLES.READ_WRITE);

        assert.deepEqual(sessions.map(session => session.role), [SmpAccess.ROLES.READ_ONLY, SmpAccess.ROLES.READ_WRITE]);
        assert.equal(manager.get(first.id)?.role, SmpAccess.ROLES.READ_ONLY);
    });

    it("keeps write roles independent between documents", () => {
        const manager = new SmpRelaySessionManager();
        const first = manager.create(socket(), socket(), "doc-1", "Design", "Claude");
        const second = manager.create(socket(), socket(), "doc-2", "Prototype", "Cursor");

        assert.equal(first.role, SmpAccess.ROLES.READ_WRITE);
        assert.equal(second.role, SmpAccess.ROLES.READ_WRITE);
    });
});