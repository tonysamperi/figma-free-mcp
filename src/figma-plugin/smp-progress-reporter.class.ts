/// <reference types="@figma/plugin-typings" />

import { delay } from "es-toolkit";
//
import { SmpProgressStatuses } from "./smp-progress-statuses.enum";
import type { SmpPluginTypes } from "./smp-plugin-types.namespace";
import { SmpPluginUtils } from "./smp-plugin-utils.class";

export class SmpProgressReporter {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static generateCommandId(): string {
    return SmpPluginUtils.generateCommandId();
  }

  static async report(
    commandId: string,
    commandType: string,
    status: SmpProgressStatuses,
    progress: number,
    totalItems: number,
    processedItems: number,
    message: string,
    payload?: SmpPluginTypes.ProgressPayload | null,
  ): Promise<SmpPluginTypes.CommandProgressUpdate> {
    const update: SmpPluginTypes.CommandProgressUpdate = {
      type: "command_progress",
      commandId,
      commandType,
      status,
      progress,
      totalItems,
      processedItems,
      message,
      timestamp: Date.now(),
      ...this._chunkInfo(payload),
      ...(payload ? { payload } : {}),
    };

    figma.ui.postMessage(update);
    console.log(`Progress update: ${status} - ${progress}% - ${message}`);

    // Yield so the Figma plugin sandbox flushes postMessage to ui.html.
    await delay(0);
    return update;
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static _chunkInfo(payload?: SmpPluginTypes.ProgressPayload | null) {
    return payload?.currentChunk !== undefined && payload?.totalChunks !== undefined
      ? {
          currentChunk: payload.currentChunk,
          totalChunks: payload.totalChunks,
          chunkSize: payload.chunkSize,
        }
      : {};
  }
}
