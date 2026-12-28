import {watch as watchDirectory} from "node:fs";
import {copyFile, readFile, mkdir, writeFile} from "node:fs/promises";
import {parseArgs} from "node:util";
import tsup from "tsup";

const {values} = parseArgs({
    options: {
        watch: {type: "boolean", default: false}
    },
    strict: false
});
const watch = values.watch;
const SMP_PLUGIN_OUTPUT_DIR = "dist/figma-plugin";
const SMP_PLUGIN_STYLESHEET_LINK = "<link rel=\"stylesheet\" href=\"./ui.css\"/>";
const SMP_PLUGIN_SCRIPT_TAG = "<script src=\"./ui.js\"></script>";
let syncQueue = Promise.resolve();

async function syncPluginAssets() {
    const syncPromise = syncQueue.then(async () => {
        const [uiHtml, uiCss, uiJs] = await Promise.all([
            readFile("src/figma-plugin/ui.html", "utf8"),
            readFile("src/figma-plugin/ui.css", "utf8"),
            readFile("src/figma-plugin/ui.js", "utf8")
        ]);
        const stylesheetOccurrences = uiHtml.split(SMP_PLUGIN_STYLESHEET_LINK).length - 1;
        const scriptOccurrences = uiHtml.split(SMP_PLUGIN_SCRIPT_TAG).length - 1;

        if (stylesheetOccurrences !== 1) {
            throw new Error(`Expected exactly one ${SMP_PLUGIN_STYLESHEET_LINK} in ui.html.`);
        }

        if (scriptOccurrences !== 1) {
            throw new Error(`Expected exactly one ${SMP_PLUGIN_SCRIPT_TAG} in ui.html.`);
        }

        const bundledUiHtml = uiHtml
            .replace(SMP_PLUGIN_STYLESHEET_LINK, () => `<style>\n${uiCss}\n        </style>`)
            .replace(SMP_PLUGIN_SCRIPT_TAG, () => `<script>\n${uiJs}\n        </script>`);

        await mkdir(SMP_PLUGIN_OUTPUT_DIR, {recursive: true});
        await Promise.all([
            copyFile("src/figma-plugin/manifest.json", `${SMP_PLUGIN_OUTPUT_DIR}/manifest.json`),
            writeFile(`${SMP_PLUGIN_OUTPUT_DIR}/ui.html`, bundledUiHtml, "utf8")
        ]);
    });
    syncQueue = syncPromise.catch(() => {});
    return syncPromise;
}

async function doBuild() {

    const assetFiles = [
        "src/figma-plugin/ui.html",
        "src/figma-plugin/ui.css",
        "src/figma-plugin/ui.js",
        "src/figma-plugin/manifest.json"
    ];

    let watchers = [];
    if (watch) {
        const assetNames = new Set(assetFiles.map((file) => file.split("/").at(-1)));
        let debounceTimer;
        const scheduleSync = () => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                syncPluginAssets()
                    .catch((err) => {
                        console.error("❌ Asset sync errored", err);
                    });
            }, 80);
        };

        watchers = [watchDirectory("src/figma-plugin", (_eventType, filename) => {
            const fileName = filename?.toString();
            if (!fileName || assetNames.has(fileName)) {
                scheduleSync();
            }
        })];
        const cleanup = () => {
            for (const w of watchers) {
                w.close();
            }
        };
        process.once("SIGINT", () => {
            cleanup();
            process.exit(0);
        });
        process.once("SIGTERM", () => {
            cleanup();
            process.exit(0);
        });
    }

    await Promise.all([
        // SERVER BUILD
        tsup.build({
            entry: ["src/server/server.ts"],
            format: ["esm"],
            dts: !1,
            clean: !watch,
            outDir: "dist/server",
            target: "node18",
            sourcemap: !0,
            minify: !0,
            splitting: !1,
            bundle: !0,
            watch
        }),
        // WEBSOCKET RELAY BUILD
        tsup.build({
            entry: ["src/socket.ts"],
            format: ["esm"],
            dts: !1,
            clean: !watch,
            outDir: "dist/socket",
            target: "node18",
            sourcemap: !0,
            minify: !0,
            splitting: !1,
            bundle: !0,
            watch
        }),
        // DOCKER ENTRYPOINT BUILD
        tsup.build({
            entry: {
                docker: "src/docker.ts"
            },
            format: ["esm"],
            dts: !1,
            clean: !watch,
            outDir: "dist/docker",
            target: "node18",
            sourcemap: !0,
            minify: !0,
            splitting: !1,
            bundle: !0,
            watch
        }),
        // PLUGIN BUILD
        tsup.build({
            entry: {
                index: "src/figma-plugin/index.ts"
            },
            format: ["iife"],
            dts: !1,
            clean: !watch,
            outDir: SMP_PLUGIN_OUTPUT_DIR,
            platform: "browser",
            target: "es2017",
            sourcemap: !1,
            minify: !1,
            splitting: !1,
            bundle: !0,
            watch,
            onSuccess: syncPluginAssets
        })
    ]);

    console.log("✅ Build completed w/ tsup!");
}

try {
    await doBuild();
}
catch (e) {
    console.error("❌ Build errored", e);
    process.exitCode = 1;
}
