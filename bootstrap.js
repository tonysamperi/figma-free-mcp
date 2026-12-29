import {spawn} from "node:child_process";
import {access, readdir, stat} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const SMP_PROJECT_ROOT = fileURLToPath(new URL(".", import.meta.url));
const SMP_BUILD_INPUTS = ["src", "build.config.js", "package.json", "tsconfig.json"];
const SMP_BUILD_OUTPUTS = [
    "dist/docker/docker.js",
    "dist/figma-plugin/index.global.js",
    "dist/figma-plugin/manifest.json",
    "dist/figma-plugin/ui.html",
    "dist/server/server.js",
    "dist/socket/socket.js"
];
const SMP_REQUIRED_PACKAGES = [
    "node_modules/@modelcontextprotocol/sdk/package.json",
    "node_modules/tsup/package.json"
];
let smpActiveChild;
let smpShutdownSignal;

function smpForwardSignal(signal) {
    smpShutdownSignal = signal;
    smpActiveChild?.kill(signal);
}

async function smpPathExists(path) {
    try {
        await access(join(SMP_PROJECT_ROOT, path));
        return true;
    }
    catch {
        return false;
    }
}

async function smpNewestModificationTime(path) {
    const filePath = join(SMP_PROJECT_ROOT, path);
    const fileStats = await stat(filePath);
    if (!fileStats.isDirectory()) return fileStats.mtimeMs;

    const entries = await readdir(filePath, {withFileTypes: true});
    const childTimes = await Promise.all(entries
        .filter(entry => entry.isDirectory() || entry.isFile())
        .map(entry => smpNewestModificationTime(join(path, entry.name))));
    return Math.max(fileStats.mtimeMs, ...childTimes);
}

async function smpRunCommand(command, args) {
    const child = spawn(command, args, {
        cwd: SMP_PROJECT_ROOT,
        env: {...process.env, CI: process.env.CI ?? "true"},
        shell: process.platform === "win32",
        stdio: ["ignore", "pipe", "pipe"]
    });
    smpActiveChild = child;
    child.stdout?.pipe(process.stderr);
    child.stderr?.pipe(process.stderr);

    try {
        const exitCode = await new Promise((resolve, reject) => {
            child.once("error", reject);
            child.once("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
        });
        if (exitCode !== 0 && !smpShutdownSignal) {
            throw new Error(`${command} ${args.join(" ")} exited with code ${exitCode}`);
        }
    }
    finally {
        smpActiveChild = undefined;
    }
}

async function smpEnsureDependencies() {
    const packageLockPath = join(SMP_PROJECT_ROOT, "package-lock.json");
    const installedLockPath = join(SMP_PROJECT_ROOT, "node_modules/.package-lock.json");
    const [hasPackages, hasInstalledLock] = await Promise.all([
        Promise.all(SMP_REQUIRED_PACKAGES.map(smpPathExists)).then(results => results.every(Boolean)),
        smpPathExists("node_modules/.package-lock.json")
    ]);
    const lockIsStale = hasInstalledLock && (await stat(packageLockPath)).mtimeMs > (await stat(installedLockPath)).mtimeMs;
    if (hasPackages && hasInstalledLock && !lockIsStale) return;

    process.stderr.write("Preparing FigmaFreeMCP dependencies…\n");
    await smpRunCommand("npm", ["ci", "--no-audit", "--no-fund"]);
}

async function smpBuildIsCurrent() {
    const outputExists = await Promise.all(SMP_BUILD_OUTPUTS.map(smpPathExists));
    if (outputExists.some(exists => !exists)) return false;

    const [inputTimes, outputTimes] = await Promise.all([
        Promise.all(SMP_BUILD_INPUTS.map(smpNewestModificationTime)),
        Promise.all(SMP_BUILD_OUTPUTS.map(smpNewestModificationTime))
    ]);
    return Math.max(...inputTimes) <= Math.min(...outputTimes);
}

async function smpEnsureBuild() {
    if (await smpBuildIsCurrent()) return;

    process.stderr.write("Building FigmaFreeMCP…\n");
    await smpRunCommand("npm", ["run", "build"]);
}

async function smpStartMcpServer() {
    const serverPath = join(SMP_PROJECT_ROOT, "dist/docker/docker.js");
    const child = spawn(process.execPath, [serverPath], {
        cwd: SMP_PROJECT_ROOT,
        env: process.env,
        stdio: "inherit"
    });
    smpActiveChild = child;

    try {
        const exitCode = await new Promise((resolve, reject) => {
            child.once("error", reject);
            child.once("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
        });
        process.exitCode = smpShutdownSignal ? 0 : exitCode;
    }
    finally {
        smpActiveChild = undefined;
    }
}

async function smpBootstrap() {
    process.chdir(SMP_PROJECT_ROOT);
    const nodeMajorVersion = Number(process.versions.node.split(".")[0]);
    if (nodeMajorVersion < 24) throw new Error("FigmaFreeMCP requires Node.js 24 or newer.");

    await smpEnsureDependencies();
    if (smpShutdownSignal) return;
    await smpEnsureBuild();
    if (smpShutdownSignal) return;
    if (process.argv.includes("--setup-only")) return;
    await smpStartMcpServer();
}

process.once("SIGINT", () => smpForwardSignal("SIGINT"));
process.once("SIGTERM", () => smpForwardSignal("SIGTERM"));

try {
    await smpBootstrap();
}
catch (error) {
    process.stderr.write(`FigmaFreeMCP bootstrap failed: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
}