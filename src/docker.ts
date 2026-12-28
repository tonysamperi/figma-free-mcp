import {spawn, type ChildProcess} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
import {fileURLToPath} from "node:url";

const SMP_DOCKER_RELAY_PORT = 3055;
const SMP_DOCKER_RELAY_URL = `http://127.0.0.1:${SMP_DOCKER_RELAY_PORT}/`;
let smpRelaySpawnError: Error | undefined;

async function smpWaitForRelay(relay: ChildProcess): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt++) {
        if (smpRelaySpawnError) throw smpRelaySpawnError;
        if (relay.exitCode !== null) throw new Error(`WebSocket relay exited with code ${relay.exitCode}`);

        try {
            const response = await fetch(SMP_DOCKER_RELAY_URL);
            if (response.ok) return;
        }
        catch {}

        await delay(100);
    }

    throw new Error("WebSocket relay did not become ready within 10 seconds");
}

function smpCreateRelay(): ChildProcess {
    const relayPath = fileURLToPath(new URL("../socket/socket.js", import.meta.url));
    const relay = spawn(process.execPath, [relayPath], {
        env: {...process.env, HOST: process.env.HOST ?? "127.0.0.1", PORT: String(SMP_DOCKER_RELAY_PORT)},
        stdio: ["ignore", "pipe", "pipe"]
    });
    relay.stdout?.on("data", data => process.stderr.write(data));
    relay.stderr?.pipe(process.stderr);
    relay.once("error", error => { smpRelaySpawnError = error; });

    return relay;
}

async function smpRunMcpServer(relay: ChildProcess, serverPath: string): Promise<number> {
    const mcpServer = spawn(process.execPath, [serverPath], {stdio: "inherit"});
    let isStopping = false;
    const stopServices = (signal: NodeJS.Signals): void => {
        isStopping = true;
        mcpServer.kill(signal);
        relay.kill(signal);
    };

    process.once("SIGINT", () => stopServices("SIGINT"));
    process.once("SIGTERM", () => stopServices("SIGTERM"));

    relay.once("exit", code => {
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
    relay.kill("SIGTERM");
    return exitCode ?? 1;
}

async function smpStartDockerServices(): Promise<void> {
    const serverPath = fileURLToPath(new URL("../server/server.js", import.meta.url));
    const relay = smpCreateRelay();

    try {
        await smpWaitForRelay(relay);
        process.exitCode = await smpRunMcpServer(relay, serverPath);
    }
    catch (error) {
        process.stderr.write(`Could not start Docker services: ${error instanceof Error ? error.message : String(error)}\n`);
        relay.kill("SIGTERM");
        process.exitCode = 1;
    }
}

await smpStartDockerServices();