import type {SmpFigmaCommand} from "./smp-figma-command.const.js";

export interface SmpMcpToolDependencies {
    joinChannel: (channelName: string) => Promise<void>;
    readFile: typeof import("node:fs/promises").readFile;
    sendCommandToFigma: (command: SmpFigmaCommand, params?: Record<string, unknown>, timeoutMs?: number) => Promise<unknown>;
}
