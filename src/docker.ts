import {spawn, type ChildProcess} from "node:child_process";
import {fileURLToPath} from "node:url";

const SMP_DOCKER_RELAY_PORT = 3055;
const SMP_DOCKER_RELAY_URL = `http://127.0.0.1:${SMP_DOCKER_RELAY_PORT}/`;

async function smpIsRelayAvailable(): Promise<boolean> {
    try {
        const response = await fetch(SMP_DOCKER_RELAY_URL, {signal: AbortSignal.timeout(500)});
        return response.ok && await response.text() === "WebSocket server running";
    }
    catch {
        return false;
    }
}

function smpCreateRelay(): {child: ChildProcess; ready: Promise<void>} {
    const relayPath = fileURLToPath(new URL("../socket/socket.js", import.meta.url));
    const child = spawn(process.execPath, [relayPath], {
        env: {...process.env, HOST: process.env.HOST ?? "127.0.0.1", PORT: String(SMP_DOCKER_RELAY_PORT)},
        stdio: ["ignore", "pipe", "pipe"]
    });
    let isReady = false;
    let timeout: ReturnType<typeof setTimeout>;
    const ready = new Promise<void>((resolve, reject) => {
        timeout = setTimeout(() => reject(new Error("WebSocket relay did not become ready within 10 seconds")), 10000);
        child.stdout?.on("data", data => {
            process.stderr.write(data);
            if (!data.toString().includes("WebSocket server running on ")) return;
            isReady = true;
            clearTimeout(timeout);
            resolve();
        });
        child.once("error", error => {
            clearTimeout(timeout);
            reject(error);
        });
        child.once("exit", code => {
            if (isReady) return;
            clearTimeout(timeout);
            reject(new Error(`WebSocket relay exited with code ${code}`));
        });
    });
    child.stderr?.pipe(process.stderr);

    return {child, ready};
}

async function smpStartRelay(): Promise<ChildProcess | undefined> {
    if (await smpIsRelayAvailable()) return;
    const relay = smpCreateRelay();

    try {
        await relay.ready;
        return relay.child;
    }
    catch (error) {
        relay.child.kill("SIGTERM");
        if (await smpIsRelayAvailable()) return;
        throw error;
    }
}

async function smpRunMcpServer(relay: ChildProcess | undefined, serverPath: string): Promise<number> {
    const mcpServer = spawn(process.execPath, [serverPath], {stdio: "inherit"});
    let isStopping = false;
    const stopServices = (signal: NodeJS.Signals): void => {
        isStopping = true;
        mcpServer.kill(signal);
        relay?.kill(signal);
    };

    process.once("SIGINT", () => stopServices("SIGINT"));
    process.once("SIGTERM", () => stopServices("SIGTERM"));

    relay?.once("exit", code => {
        if (isStopping) return;
        process.stderr.write(`WebSocket relay exited unexpectedly with code ${code}\n`);
        process.exitCode = 1;
        mcpServer.kill("SIGTERM");
    });

    const exitCode = await new Promise<number | null>((resolve, reject) => {
        mcpServer.once("error", reject);
        mcpServer.once("exit", resolve);
    });
    isStopping = true;
    relay?.kill("SIGTERM");
    return exitCode ?? 1;
}

async function smpStartDockerServices(): Promise<void> {
    const serverPath = fileURLToPath(new URL("../server/server.js", import.meta.url));
    let relay: ChildProcess | undefined;

    try {
        relay = await smpStartRelay();
        process.exitCode = await smpRunMcpServer(relay, serverPath);
    }
    catch (error) {
        process.stderr.write(`Could not start Docker services: ${error instanceof Error ? error.message : String(error)}\n`);
        relay?.kill("SIGTERM");
        process.exitCode = 1;
    }
}

await smpStartDockerServices();