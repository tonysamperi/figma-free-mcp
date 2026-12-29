// WebSocket connection state
const state = {
    connected: false,
    socket: null,
    serverPort: 3055,
    pendingRequests: new Map(),
    channel: null,
    initialized: false,
    pendingConnectionPort: null
};

// UI Elements
const portInput = document.getElementById("port");
const portDisplay = document.getElementById("port-value");
const portEditButton = document.getElementById("btn-edit-port");
const portDialog = document.getElementById("port-dialog");
const portError = document.getElementById("port-error");
const connectButton = document.getElementById("btn-connect");
const connectionIndicator = document.getElementById("connection-indicator");
const portContainer = document.getElementById("port-container");
const connectedDetails = document.getElementById("connected-details");
const connectedNotice = document.getElementById("connected-notice");
const connectedPortDisplay = document.getElementById("connected-port-value");
const connectedChannelDisplay = document.getElementById("connected-channel-value");
const isDevMode = new URLSearchParams(window.location.search).get("dev") === "1";

// Add UI elements for progress tracking
const progressContainer = document.getElementById("progress-container");
const progressBar = document.getElementById("progress-bar");
const progressMessage = document.getElementById("progress-message");
const progressStatus = document.getElementById("progress-status");
const progressPercentage = document.getElementById("progress-percentage");

// Initialize UI
function updateConnectionStatus(isConnected) {
    state.connected = isConnected;
    const status = isConnected ? "Connected" : "Disconnected";
    connectionIndicator.className = `connection-indicator ${isConnected ? "connected" : "disconnected"}`;
    connectionIndicator.setAttribute("aria-label", status);
    connectionIndicator.title = status;
    portContainer.classList.toggle("hidden", isConnected);
    connectedDetails.classList.toggle("hidden", !isConnected);
    connectedNotice.classList.toggle("hidden", !isConnected);
    connectedPortDisplay.textContent = String(state.serverPort);
    connectedChannelDisplay.textContent = state.channel || "—";

    // Update connect button text and style based on connection state
    connectButton.textContent = isConnected ? "Disconnect" : "Connect";
    connectButton.className = isConnected ? "secondary connect-button hidden" : "primary connect-button";
    portEditButton.disabled = isConnected;
}

// Connect to WebSocket server
async function connectToServer(port) {
    try {
        if (!state.initialized) {
            state.pendingConnectionPort = port;
            return;
        }

        if (state.connected && state.socket) {
            updateConnectionStatus(true);
            return;
        }

        if (!state.channel) {
            throw new Error("The saved Figma document channel is unavailable");
        }

        state.serverPort = port;
        const wsUrl = `ws://localhost:${port}`;

        state.socket = new WebSocket(wsUrl);

        state.socket.onopen = () => {
            const channelName = state.channel;
            console.log("Joining saved channel:", channelName);

            state.socket.send(
                JSON.stringify({
                    type: "join",
                    channel: channelName.trim()
                })
            );
        };

        state.socket.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                console.log("Received message:", data);

                if (data.type === "system") {
                    // Successfully joined channel
                    if (data.message && data.message.result) {
                        state.connected = true;
                        const channelName = data.channel;
                        state.channel = channelName || state.channel;
                        updateConnectionStatus(true);

                        // Notify the plugin code
                        parent.postMessage(
                            {
                                pluginMessage: {
                                    type: "notify",
                                    message: `Connected to Cursor MCP server on port ${port} in channel: ${channelName}`
                                }
                            },
                            "*"
                        );
                    }
                }
                else if (data.type === "error") {
                    console.error("Error:", data.message);
                    updateConnectionStatus(false);
                    state.socket.close();
                }

                handleSocketMessage(data);
            }
            catch (error) {
                console.error("Error parsing message:", error);
            }
        };

        state.socket.onclose = () => {
            state.connected = false;
            state.socket = null;
            updateConnectionStatus(false);
        };

        state.socket.onerror = (error) => {
            console.error("WebSocket error:", error);
            updateConnectionStatus(false);
            state.connected = false;
            state.socket = null;
        };
    }
    catch (error) {
        console.error("Connection error:", error);
        updateConnectionStatus(false);
    }
}

// Disconnect from websocket server
function disconnectFromServer() {
    if (state.socket) {
        state.socket.close();
        state.socket = null;
        state.connected = false;
        updateConnectionStatus(false);
    }
}

// Handle messages from the WebSocket
async function handleSocketMessage(payload) {
    const data = payload.message;
    console.log("handleSocketMessage", data);

    // If it's a response to a previous request
    if (data.id && state.pendingRequests.has(data.id)) {
        const {resolve, reject} = state.pendingRequests.get(data.id);
        state.pendingRequests.delete(data.id);

        if (data.error) {
            reject(new Error(data.error));
        }
        else {
            resolve(data.result);
        }
        return;
    }

    // If it's a new command
    if (data.command) {
        try {
            state.activeRequestId = data.id;

            // Send the command to the plugin code
            parent.postMessage(
                {
                    pluginMessage: {
                        type: "execute-command",
                        id: data.id,
                        command: data.command,
                        params: data.params
                    }
                },
                "*"
            );
        }
        catch (error) {
            // Send error back to WebSocket
            sendErrorResponse(
                data.id,
                error.message || "Error executing command"
            );
        }
    }
}

// Send success response back to WebSocket
function sendSuccessResponse(id, result) {
    if (!state.connected || !state.socket) {
        console.error("Cannot send response: socket not connected");
        return;
    }

    state.socket.send(
        JSON.stringify({
            id,
            type: "message",
            channel: state.channel,
            message: {
                id,
                result
            }
        })
    );
}

// Send error response back to WebSocket
function sendErrorResponse(id, errorMessage) {
    if (!state.connected || !state.socket) {
        console.error("Cannot send error response: socket not connected");
        return;
    }

    state.socket.send(
        JSON.stringify({
            id,
            type: "message",
            channel: state.channel,
            message: {
                id,
                error: errorMessage,
                result: {}
            }
        })
    );
}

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

// Replace the separate connect/disconnect button listeners with a single toggle
connectButton.addEventListener("click", () => {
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

// Function to update progress UI
function updateProgressUI(progressData) {
    // Show progress container if hidden
    progressContainer.classList.remove("hidden");

    // Update progress bar
    const progress = progressData.progress || 0;
    progressBar.style.width = `${progress}%`;
    progressPercentage.textContent = `${progress}%`;

    // Update message
    progressMessage.textContent =
        progressData.message || "Operation in progress";

    // Update status text based on operation state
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

        // Hide progress container after 5 seconds
        setTimeout(() => {
            progressContainer.classList.add("hidden");
        }, 5000);
    }
    else if (progressData.status === "error") {
        progressStatus.textContent = "Error";
        progressStatus.className = "operation-error";
    }
}

// Send operation progress update to server
function sendProgressUpdateToServer(progressData) {
    if (!state.connected || !state.socket) {
        console.error("Cannot send progress update: socket not connected");
        return;
    }

    console.log("Sending progress update to server:", progressData);

    const requestId = state.activeRequestId || progressData.commandId;
    state.socket.send(
        JSON.stringify({
            id: requestId,
            type: "progress_update",
            channel: state.channel,
            message: {
                id: requestId,
                type: "progress_update",
                data: progressData
            }
        })
    );
}

// Listen for messages from the plugin code
window.onmessage = (event) => {
    const message = event.data.pluginMessage;
    if (!message) {
        return;
    }

    console.log("Received message from plugin:", message);

    switch (message.type) {
        case "init-settings":
            state.serverPort = message.settings.serverPort || 3055;
            state.channel = message.settings.channel;
            state.initialized = true;
            portInput.value = state.serverPort;
            portDisplay.textContent = String(state.serverPort);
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
            // Forward the result from plugin code back to WebSocket
            sendSuccessResponse(message.id, message.result);
            break;
        case "command-error":
            // Forward the error from plugin code back to WebSocket
            sendErrorResponse(message.id, message.error);
            break;
        case "command_progress":
            // Update UI with progress information
            updateProgressUI(message);
            // Forward progress update to server
            sendProgressUpdateToServer(message);
            break;
    }
};
