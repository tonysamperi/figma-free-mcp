import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {describe, it} from "node:test";

type FakeEvent = { preventDefault: () => void; target: { closest: (selector: string) => FakeElement | null } };
type FakeListener = (event: FakeEvent) => void;
type FakeWebSocket = {
    open: () => void;
    receive: (message: Record<string, unknown>) => void;
    sentMessages: Record<string, unknown>[];
};

class FakeElement {
    className = "";
    textContent = "";
    innerHTML = "";
    value = "";
    disabled = false;
    title = "";
    type = "";
    style: Record<string, string> = {};
    dataset: Record<string, string> = {};
    attributes = new Map<string, string>();
    children: FakeElement[] = [];
    readonly listeners = new Map<string, FakeListener>();
    private readonly _classes = new Set<string>();
    readonly classList = {
        add: (name: string) => this._classes.add(name),
        contains: (name: string) => this._classes.has(name),
        remove: (name: string) => this._classes.delete(name),
        toggle: (name: string, force?: boolean) => {
            const shouldAdd = force ?? !this._classes.has(name);
            if (shouldAdd) this._classes.add(name);
            else this._classes.delete(name);
            return shouldAdd;
        }
    };

    addEventListener(type: string, listener: FakeListener): void {
        this.listeners.set(type, listener);
    }

    append(...children: FakeElement[]): void {
        this.children.push(...children);
    }

    close(): void {}

    focus(): void {}

    replaceChildren(...children: FakeElement[]): void {
        this.children = children;
        this.innerHTML = "";
    }

    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
        if (name.startsWith("data-")) {
            this.dataset[name.slice(5).replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase())] = value;
        }
    }

    showModal(): void {}

    trigger(type: string, target: FakeElement = this): void {
        this.listeners.get(type)?.({
            preventDefault: () => {},
            target: {closest: selector => selector === "button" ? target : null}
        });
    }
}

function createUiHarness() {
    const elements = new Map<string, FakeElement>();
    const parentMessages: unknown[] = [];
    const websocketUrls: string[] = [];
    const sockets: FakeWebSocket[] = [];
    const playedTones: Array<{ frequency: number; type: string }> = [];
    class FakeAudioContext {
        currentTime = 0;
        state = "running";
        destination = {};

        resume(): Promise<void> {
            return Promise.resolve();
        }

        createOscillator() {
            const oscillator = {
                type: "sine",
                frequency: {
                    setValueAtTime: (frequency: number) => {
                        playedTones.push({frequency, type: oscillator.type});
                    }
                },
                connect: () => {},
                start: () => {},
                stop: () => {}
            };
            return oscillator;
        }

        createGain() {
            return {
                gain: {
                    setValueAtTime: () => {},
                    linearRampToValueAtTime: () => {},
                    exponentialRampToValueAtTime: () => {}
                },
                connect: () => {}
            };
        }
    }
    const window = {location: {search: ""}, AudioContext: FakeAudioContext} as {
        AudioContext: typeof FakeAudioContext;
        location: { search: string };
        onmessage?: (event: { data: { pluginMessage?: Record<string, unknown> } }) => void;
    };
    const websocket = class {
        static readonly OPEN = 1;
        readonly readyState = 1;
        readonly sentMessages: Record<string, unknown>[] = [];
        onopen?: () => void;
        onclose?: () => void;
        onmessage?: (event: { data: string }) => void;

        constructor(url: string) {
            websocketUrls.push(url);
            sockets.push(this);
        }

        close(): void {
            this.onclose?.();
        }

        send(message: string): void {
            this.sentMessages.push(JSON.parse(message) as Record<string, unknown>);
        }

        open(): void {
            this.onopen?.();
        }

        receive(message: Record<string, unknown>): void {
            this.onmessage?.({data: JSON.stringify(message)});
        }
    };
    runInNewContext(readFileSync(new URL("./ui.js", import.meta.url), "utf8"), {
        URLSearchParams,
        console: {error: () => {}},
        document: {
            createElement: () => new FakeElement(),
            getElementById: (id: string) => {
                const element = elements.get(id) ?? new FakeElement();
                elements.set(id, element);
                return element;
            }
        },
        parent: {postMessage: (message: unknown) => parentMessages.push(message)},
        window,
        WebSocket: websocket
    });
    return {elements, parentMessages, playedTones, sockets, websocketUrls, window};
}

function initialiseUi(harness: ReturnType<typeof createUiHarness>): void {
    harness.window.onmessage?.({
        data: {
            pluginMessage: {
                type: "init-settings",
                settings: {serverPort: 3055, documentId: "test-document", documentName: "Test"}
            }
        }
    });
    harness.elements.get("btn-connect")?.trigger("click");
}

function connectRelay(harness: ReturnType<typeof createUiHarness>): FakeWebSocket | undefined {
    const socket = harness.sockets[0];
    socket?.open();
    socket?.receive({type: "plugin_registered"});
    return socket;
}

function receiveClientState(socket: FakeWebSocket | undefined): void {
    socket?.receive({type: "access_request", requestId: "request-1", clientName: "Claude"});
    socket?.receive({
        type: "sessions_updated",
        sessions: [
            {id: "session-rw", clientName: "Junie", role: "RW"},
            {id: "session-r", clientName: "Claude", role: "R"}
        ]
    });
}

describe("Figma plugin UI", () => {
    it("requests settings after its message listener is ready and connects once settings arrive", () => {
        const harness = createUiHarness();
        const initialMessage = harness.parentMessages[0] as { pluginMessage?: { type?: string } } | undefined;
        assert.equal(initialMessage?.pluginMessage?.type, "request-settings");
        initialiseUi(harness);
        assert.deepEqual(harness.websocketUrls, ["ws://localhost:3055"]);
    });

    it("shows client counts and provides write and revoke actions in the dedicated screen", () => {
        const harness = createUiHarness();
        initialiseUi(harness);
        const accessManagerButton = harness.elements.get("btn-access-manager");
        accessManagerButton?.trigger("click");
        assert.equal(harness.elements.get("home-screen")?.classList.contains("hidden"), true);
        assert.equal(harness.elements.get("access-manager")?.classList.contains("hidden"), false);
        harness.elements.get("btn-close-access-manager")?.trigger("click");

        const socket = connectRelay(harness);
        receiveClientState(socket);
        assert.equal(harness.elements.get("connected-count")?.textContent, "2");
        assert.equal(harness.elements.get("pending-count")?.textContent, "1");
        assert.equal(accessManagerButton?.attributes.get("aria-label"), "Manage clients: 2 connected, 1 pending requests");

        const sessionsList = harness.elements.get("sessions-list");
        const [rwSession, readOnlySession] = sessionsList?.children ?? [];
        const downgradeButton = rwSession?.children[1];
        const grantButton = readOnlySession?.children[1];
        const revokeButton = readOnlySession?.children[2];
        assert.equal(downgradeButton?.disabled, false);
        assert.equal(downgradeButton?.attributes.get("aria-label"), "Set read-only");
        assert.equal(grantButton?.disabled, false);
        assert.equal(grantButton?.attributes.get("aria-label"), "Grant write access");
        assert.equal(revokeButton?.attributes.get("aria-label"), "Revoke access");
        if (sessionsList && downgradeButton) sessionsList.trigger("click", downgradeButton);
        assert.deepEqual(socket?.sentMessages.at(-1), {type: "set_session_role", sessionId: "session-rw", role: "R"});
        if (sessionsList && grantButton) sessionsList.trigger("click", grantButton);
        assert.deepEqual(socket?.sentMessages.at(-1), {type: "set_session_role", sessionId: "session-r", role: "RW"});
        if (sessionsList && revokeButton) sessionsList.trigger("click", revokeButton);
        assert.deepEqual(socket?.sentMessages.at(-1), {type: "revoke_session", sessionId: "session-r"});

        const pendingList = harness.elements.get("pending-access-list");
        const approveButton = pendingList?.children[0]?.children[1];
        if (pendingList && approveButton) pendingList.trigger("click", approveButton);
        assert.deepEqual(socket?.sentMessages.at(-1), {type: "access_decision", requestId: "request-1", approved: true});
        assert.equal(harness.elements.get("pending-count")?.textContent, "0");
    });

    it("plays sounds for key events and respects the persisted mute toggle", () => {
        const harness = createUiHarness();
        initialiseUi(harness);
        const socket = connectRelay(harness);
        assert.equal(harness.playedTones.length, 2);

        socket?.receive({type: "access_request", requestId: "request-2", clientName: "Cursor"});
        assert.equal(harness.playedTones.length, 4);

        socket?.receive({type: "access_request", requestId: "request-2", clientName: "Cursor"});
        assert.equal(harness.playedTones.length, 4);

        socket?.receive({type: "sessions_updated", sessions: [{id: "session-1", clientName: "Cursor", role: "R"}]});
        const sessionsList = harness.elements.get("sessions-list");
        const revokeButton = sessionsList?.children[0]?.children[2];
        if (sessionsList && revokeButton) sessionsList.trigger("click", revokeButton);
        assert.equal(harness.playedTones.length, 6);

        const soundToggle = harness.elements.get("btn-sound-toggle");
        soundToggle?.trigger("click");
        assert.equal(soundToggle?.attributes.get("aria-pressed"), "true");
        assert.equal(soundToggle?.classList.contains("muted"), true);
        assert.deepEqual(JSON.parse(JSON.stringify(harness.parentMessages.at(-1))), {
            pluginMessage: {type: "update-settings", soundsEnabled: false}
        });

        harness.elements.get("btn-connect")?.trigger("click");
        assert.equal(harness.playedTones.length, 6);
    });
});