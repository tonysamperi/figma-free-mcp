const state = {
    connected: false,
    connecting: false,
    socket: null,
    serverPort: 3055,
    activeRequests: new Map(),
    documentId: null,
    documentName: "",
    initialized: false,
    pendingConnectionPort: null,
    pendingAccessRequests: new Map(),
    sessions: [],
    soundsEnabled: true,
    audioContext: null
};

const portInput = document.getElementById("port");
const portDisplay = document.getElementById("port-value");
const portEditButton = document.getElementById("btn-edit-port");
const portDialog = document.getElementById("port-dialog");
const portError = document.getElementById("port-error");
const connectButton = document.getElementById("btn-connect");
const connectionMessage = document.getElementById("connection-message");
const connectionIndicator = document.getElementById("connection-indicator");
const portContainer = document.getElementById("port-container");
const connectedDetails = document.getElementById("connected-details");
const connectedNotice = document.getElementById("connected-notice");
const connectedPortDisplay = document.getElementById("connected-port-value");
const connectedDocumentDisplay = document.getElementById("connected-document-value");
const accessManager = document.getElementById("access-manager");
const pendingAccessList = document.getElementById("pending-access-list");
const sessionsList = document.getElementById("sessions-list");
const accessMessage = document.getElementById("access-message");
const isDevMode = new URLSearchParams(window.location.search).get("dev") === "1";

const progressContainer = document.getElementById("progress-container");
const progressBar = document.getElementById("progress-bar");
const progressMessage = document.getElementById("progress-message");
const progressStatus = document.getElementById("progress-status");
const progressPercentage = document.getElementById("progress-percentage");
const homeScreen = document.getElementById("home-screen");
const accessManagerButton = document.getElementById("btn-access-manager");
const soundToggleButton = document.getElementById("btn-sound-toggle");
const closeAccessManagerButton = document.getElementById("btn-close-access-manager");
const connectedCount = document.getElementById("connected-count");
const pendingCount = document.getElementById("pending-count");
const sessionRoleActions = {
    RW: {
        label: "Set read-only",
        nextRole: "R",
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="7" r="3.5"/><path d="M17 11h5"/></svg>'
    },
    R: {
        label: "Grant write access",
        nextRole: "RW",
        icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="7" r="3.5"/><path d="M17 11h5m-2.5-2.5v5"/></svg>'
    }
};
const soundPatterns = {
    connected: [
        {frequency: 523.25, duration: 0.09, delay: 0, gain: 0.07, type: "sine"},
        {frequency: 659.25, duration: 0.14, delay: 0.08, gain: 0.08, type: "sine"}
    ],
    disconnected: [
        {frequency: 440, duration: 0.1, delay: 0, gain: 0.06, type: "sine"},
        {frequency: 329.63, duration: 0.16, delay: 0.09, gain: 0.06, type: "sine"}
    ],
    access_request: [
        {frequency: 783.99, duration: 0.08, delay: 0, gain: 0.08, type: "triangle"},
        {frequency: 987.77, duration: 0.12, delay: 0.1, gain: 0.08, type: "triangle"}
    ],
    revoke: [
        {frequency: 349.23, duration: 0.08, delay: 0, gain: 0.07, type: "triangle"},
        {frequency: 261.63, duration: 0.14, delay: 0.08, gain: 0.07, type: "triangle"}
    ]
};

function ensureAudioContext() {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!state.audioContext) state.audioContext = new AudioContextCtor();
    if (state.audioContext.state === "suspended") state.audioContext.resume().catch(() => {});
    return state.audioContext;
}

function playSound(eventName) {
    if (!state.soundsEnabled) return;
    const tones = soundPatterns[eventName];
    const audioContext = ensureAudioContext();
    if (!tones || !audioContext) return;
    const baseTime = audioContext.currentTime;
    tones.forEach(tone => {
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        const startTime = baseTime + tone.delay;
        oscillator.type = tone.type;
        oscillator.frequency.setValueAtTime(tone.frequency, startTime);
        gainNode.gain.setValueAtTime(0.0001, startTime);
        gainNode.gain.linearRampToValueAtTime(tone.gain, startTime + 0.012);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + tone.duration);
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        oscillator.start(startTime);
        oscillator.stop(startTime + tone.duration + 0.02);
    });
}

function updateSoundToggleUI() {
    const isMuted = !state.soundsEnabled;
    const label = isMuted ? "Unmute notification sounds" : "Mute notification sounds";
    soundToggleButton.classList.toggle("muted", isMuted);
    soundToggleButton.setAttribute("aria-pressed", String(isMuted));
    soundToggleButton.setAttribute("aria-label", label);
    soundToggleButton.title = label;
}

function updateConnectionStatus(isConnected) {
    state.connected = isConnected;
    state.connecting = false;
    connectButton.disabled = false;
    const status = isConnected ? "Connected" : "Disconnected";
    connectionIndicator.className = `connection-indicator ${isConnected ? "connected" : "disconnected"}`;
    connectionIndicator.setAttribute("aria-label", status);
    connectionIndicator.title = status;
    portContainer.classList.toggle("hidden", isConnected);
    connectedDetails.classList.toggle("hidden", !isConnected);
    connectedNotice.classList.toggle("hidden", !isConnected);
    connectedPortDisplay.textContent = String(state.serverPort);
    connectedDocumentDisplay.textContent = state.documentName || "—";

    connectButton.textContent = isConnected ? "Disconnect" : "Connect";
    connectButton.className = isConnected ? "secondary connect-button" : "primary connect-button";
    portEditButton.disabled = isConnected;
}

function updateConnectionMessage(message, isError = false) {
    connectionMessage.textContent = message;
    connectionMessage.classList.toggle("error", isError);
}

async function connectToServer(port) {
    try {
        if (!state.initialized) {
            state.pendingConnectionPort = port;
            updateConnectionMessage("Waiting for plugin settings…");
            return;
        }

        if (state.connected && state.socket) {
            updateConnectionStatus(true);
            return;
        }

        if (state.socket) return;

        if (!state.documentId) {
            throw new Error("The saved Figma document ID is unavailable");
        }

        state.serverPort = port;
        state.connecting = true;
        connectButton.disabled = true;
        updateConnectionMessage(`Connecting to relay on localhost:${port}…`);
        state.socket = new WebSocket(`ws://localhost:${port}`);

        state.socket.onopen = () => {
            updateConnectionMessage("Relay reached; registering this document…");
            sendRelayMessage({type: "register_plugin", documentId: state.documentId, documentName: state.documentName});
        };

        state.socket.onmessage = (event) => {
            try {
                handleSocketMessage(JSON.parse(event.data));
            }
            catch (error) {
                console.error("Error parsing message:", error);
            }
        };

        state.socket.onclose = () => {
            const wasConnected = state.connected;
            const wasConnecting = state.connecting;
            state.socket = null;
            state.activeRequests.clear();
            state.pendingAccessRequests.clear();
            state.sessions = [];
            renderAccessManager();
            updateConnectionStatus(false);
            if (wasConnected) {
                playSound("disconnected");
                updateConnectionMessage("Relay connection closed.", true);
            }
            if (wasConnecting) updateConnectionMessage("Relay closed before registration completed.", true);
        };

        state.socket.onerror = (error) => {
            console.error("WebSocket error:", error);
            disconnectFromServer(`Could not connect to localhost:${port}. Check that the FigmaFreeMCP relay is running.`, true);
        };
    }
    catch (error) {
        console.error("Connection error:", error);
        updateConnectionStatus(false);
        updateConnectionMessage(error instanceof Error ? error.message : "Unable to connect to the relay.", true);
    }
}

function disconnectFromServer(message = "Disconnected.", isError = false) {
    const wasConnected = state.connected;
    const socket = state.socket;
    state.socket = null;
    socket?.close();
    state.activeRequests.clear();
    state.pendingAccessRequests.clear();
    state.sessions = [];
    renderAccessManager();
    updateConnectionStatus(false);
    updateConnectionMessage(message, isError);
    if (wasConnected) playSound("disconnected");
}

function sendRelayMessage(message) {
    if (!state.socket || state.socket.readyState !== WebSocket.OPEN) return false;
    state.socket.send(JSON.stringify(message));
    return true;
}

function handleSocketMessage(data) {
    if (data.type === "plugin_registered") {
        updateConnectionStatus(true);
        updateConnectionMessage("Connected to the FigmaFreeMCP relay.");
        playSound("connected");
        sendRelayMessage({type: "list_sessions"});
        return;
    }
    if (data.type === "access_request") {
        const isNewRequest = !state.pendingAccessRequests.has(data.requestId);
        state.pendingAccessRequests.set(data.requestId, data.clientName);
        renderAccessManager();
        if (isNewRequest) playSound("access_request");
        return;
    }
    if (data.type === "access_resolved") {
        state.pendingAccessRequests.delete(data.requestId);
        renderAccessManager();
        return;
    }
    if (data.type === "sessions_updated") {
        state.sessions = Array.isArray(data.sessions) ? data.sessions : [];
        renderAccessManager();
        return;
    }
    if (data.type === "relay_error") {
        const message = data.message || "Relay error";
        accessMessage.textContent = message;
        if (state.connecting) disconnectFromServer(message, true);
        return;
    }
    if (data.type !== "session_command" || typeof data.id !== "string" || !data.message) return;
    state.activeRequests.set(data.id, data.sessionId);
    parent.postMessage({
        pluginMessage: {
            type: "execute-command",
            id: data.id,
            command: data.message.command,
            accessRole: data.role,
            params: data.message.params
        }
    }, "*");
}

function sendCommandResponse(id, result, error) {
    const sessionId = state.activeRequests.get(id);
    if (!sessionId) return;
    state.activeRequests.delete(id);
    sendRelayMessage({
        type: "session_response",
        sessionId,
        id,
        message: error ? {id, error, result: {}} : {id, result}
    });
}

function createButton(label, action, attributes = {}) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "secondary manager-button";
    button.textContent = label;
    button.dataset.action = action;
    Object.entries(attributes).forEach(([key, value]) => button.setAttribute(key, value));
    return button;
}

function createIconButton(action, sessionId, label, icon, disabled = false) {
    const button = createButton("", action, {"data-session-id": sessionId});
    button.className = "secondary manager-button manager-icon-button";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML = icon;
    button.disabled = disabled;
    return button;
}

function setAccessManagerVisible(isVisible) {
    homeScreen.classList.toggle("hidden", isVisible);
    accessManager.classList.toggle("hidden", !isVisible);
    accessManagerButton.setAttribute("aria-expanded", String(isVisible));
}

function renderAccessManager() {
    connectedCount.textContent = String(state.sessions.length);
    pendingCount.textContent = String(state.pendingAccessRequests.size);
    accessManagerButton.setAttribute("aria-label", `Manage clients: ${state.sessions.length} connected, ${state.pendingAccessRequests.size} pending requests`);
    pendingAccessList.replaceChildren();
    sessionsList.replaceChildren();
    state.pendingAccessRequests.forEach((clientName, requestId) => {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = `${clientName} is requesting access`;
        item.append(label, createButton("Approve", "approve", {"data-request-id": requestId}),
            createButton("Reject", "reject", {"data-request-id": requestId}));
        pendingAccessList.append(item);
    });
    state.sessions.forEach(session => {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = `${session.clientName} · ${session.role}`;
        const roleAction = sessionRoleActions[session.role];
        const roleButton = createIconButton("role", session.id, roleAction.label, roleAction.icon);
        roleButton.setAttribute("data-role", roleAction.nextRole);
        const revokeButton = createIconButton("revoke", session.id, "Revoke access",
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg>');
        item.append(label, roleButton, revokeButton);
        sessionsList.append(item);
    });
    if (!state.pendingAccessRequests.size) pendingAccessList.innerHTML = "<li class=\"empty-state\">No pending requests</li>";
    if (!state.sessions.length) sessionsList.innerHTML = "<li class=\"empty-state\">No active sessions</li>";
}

soundToggleButton.addEventListener("click", () => {
    state.soundsEnabled = !state.soundsEnabled;
    updateSoundToggleUI();
    ensureAudioContext();
    parent.postMessage({
        pluginMessage: {type: "update-settings", soundsEnabled: state.soundsEnabled}
    }, "*");
});

accessManagerButton.addEventListener("click", () => {
    renderAccessManager();
    setAccessManagerVisible(true);
});

closeAccessManagerButton.addEventListener("click", () => setAccessManagerVisible(false));

pendingAccessList.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    const requestId = button.dataset.requestId;
    if (!requestId) return;
    sendRelayMessage({type: "access_decision", requestId, approved: button.dataset.action === "approve"});
    state.pendingAccessRequests.delete(requestId);
    renderAccessManager();
});

sessionsList.addEventListener("click", event => {
    const button = event.target.closest("button");
    const sessionId = button?.dataset.sessionId;
    if (!button || !sessionId) return;
    if (button.dataset.action === "revoke") {
        playSound("revoke");
        sendRelayMessage({type: "revoke_session", sessionId});
    }
    if (button.dataset.action === "role" && !button.disabled && button.dataset.role) {
        sendRelayMessage({type: "set_session_role", sessionId, role: button.dataset.role});
    }
});

portEditButton.addEventListener("click", () => {
    portError.textContent = "";
    portInput.value = state.serverPort;
    portDialog.showModal();
    portInput.focus();
});

document.getElementById("btn-cancel-port").addEventListener("click", () => {
    portDialog.close();
});

document.getElementById("port-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const port = Number(portInput.value);

    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        portError.textContent = "Enter a port between 1024 and 65535.";
        return;
    }

    state.serverPort = port;
    portDisplay.textContent = String(port);
    parent.postMessage({
        pluginMessage: { type: "update-settings", serverPort: port }
    }, "*");
    portDialog.close();
});

connectButton.addEventListener("click", () => {
    ensureAudioContext();
    if (state.connected) {
        disconnectFromServer();
    }
    else if (isDevMode) {
        state.serverPort = Number(portInput.value) || state.serverPort;
        updateConnectionStatus(true);
    }
    else {
        updateConnectionStatus(false);
        connectToServer(state.serverPort);
    }
});

function updateProgressUI(progressData) {
    progressContainer.classList.remove("hidden");

    const progress = progressData.progress || 0;
    progressBar.style.width = `${progress}%`;
    progressPercentage.textContent = `${progress}%`;

    progressMessage.textContent =
        progressData.message || "Operation in progress";

    if (progressData.status === "started") {
        progressStatus.textContent = "Started";
        progressStatus.className = "";
    }
    else if (progressData.status === "in_progress") {
        progressStatus.textContent = "In Progress";
        progressStatus.className = "";
    }
    else if (progressData.status === "completed") {
        progressStatus.textContent = "Completed";
        progressStatus.className = "operation-complete";

        setTimeout(() => {
            progressContainer.classList.add("hidden");
        }, 5000);
    }
    else if (progressData.status === "error") {
        progressStatus.textContent = "Error";
        progressStatus.className = "operation-error";
    }
}

function sendProgressUpdateToServer(progressData) {
    const requestId = progressData.commandId;
    const sessionId = state.activeRequests.get(requestId);
    if (sessionId) sendRelayMessage({type: "session_progress", id: requestId, sessionId, message: progressData});
}

window.onmessage = (event) => {
    const message = event.data.pluginMessage;
    if (!message) {
        return;
    }

    switch (message.type) {
        case "init-settings":
            state.serverPort = message.settings.serverPort || 3055;
            state.soundsEnabled = typeof message.settings.soundsEnabled === "boolean" ? message.settings.soundsEnabled : true;
            state.documentId = message.settings.documentId;
            state.documentName = message.settings.documentName || "Figma document";
            state.initialized = true;
            portInput.value = state.serverPort;
            portDisplay.textContent = String(state.serverPort);
            updateSoundToggleUI();
            if (state.connected) {
                updateConnectionStatus(true);
            }
            if (state.pendingConnectionPort !== null) {
                const pendingPort = state.pendingConnectionPort;
                state.pendingConnectionPort = null;
                connectToServer(pendingPort);
            }
            break;
        case "connection-status":
            updateConnectionStatus(message.connected);
            break;
        case "auto-connect":
            connectButton.click();
            break;
        case "auto-disconnect":
            connectButton.click();
            break;
        case "command-result":
            sendCommandResponse(message.id, message.result);
            break;
        case "command-error":
            sendCommandResponse(message.id, {}, message.error);
            break;
        case "command_progress":
            updateProgressUI(message);
            sendProgressUpdateToServer(message);
            break;
    }
};

parent.postMessage({pluginMessage: {type: "request-settings"}}, "*");
