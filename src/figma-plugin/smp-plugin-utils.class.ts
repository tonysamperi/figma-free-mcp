/// <reference types="@figma/plugin-typings" />

import { correlationIdHelper } from "@tonysamperi/krypto";
import { randomInt, range } from "es-toolkit";
//
import { SMP_CHANNEL_CACHE_TTL_MS } from "./smp-figma-plugin.const";
import type { SmpPluginTypes } from "./smp-plugin-types.namespace";

const SMP_RANDOM_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const SMP_BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export class SmpPluginUtils {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static base64ToUint8Array(base64: string): Uint8Array {
    if (typeof figma.base64Decode === "function") {
      return figma.base64Decode(base64);
    }

    const clean = base64.replace(/[^A-Za-z0-9+/]/g, "");
    const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
    let byteIndex = 0;

    for (let index = 0; index < clean.length; index += 4) {
      const first = SMP_BASE64_ALPHABET.indexOf(clean[index]);
      const second = SMP_BASE64_ALPHABET.indexOf(clean[index + 1]);
      const third = SMP_BASE64_ALPHABET.indexOf(clean[index + 2]);
      const fourth = SMP_BASE64_ALPHABET.indexOf(clean[index + 3]);

      bytes[byteIndex++] = (first << 2) | (second >> 4);
      if (third !== -1) bytes[byteIndex++] = ((second & 15) << 4) | (third >> 2);
      if (fourth !== -1) bytes[byteIndex++] = ((third & 3) << 6) | fourth;
    }

    return bytes.slice(0, byteIndex);
  }

  static generateChannelName(): string {
    return correlationIdHelper().replace(/-/g, "").slice(-12);
  }

  static generateCommandId(): string {
    return `cmd_${this._randomString(24)}`;
  }

  static getNodePath(node: SceneNode): string {
    const path: string[] = [];
    let current: BaseNode | null = node;

    while (current && current.parent) {
      path.unshift(current.name);
      current = current.parent;
    }

    return path.join(" > ");
  }

  static resolveChannelCache(channel: string, createdAt: number, now = Date.now()): { channel: string; createdAt: number } {
    const hasValidCreationDate = Number.isFinite(createdAt) && createdAt > 0 && createdAt <= now;
    const isExpired = hasValidCreationDate && now - createdAt >= SMP_CHANNEL_CACHE_TTL_MS;
    if (!channel || isExpired) return {channel: this.generateChannelName(), createdAt: now};
    if (hasValidCreationDate) return {channel, createdAt};

    return {channel, createdAt: now};
  }

  static rgbaToHex(color: { r: number; g: number; b: number; a?: number }): string {
    const channels = [color.r, color.g, color.b].map((value) =>
      Math.round(value * 255).toString(16).padStart(2, "0"),
    );
    if (color.a === undefined || Math.round(color.a * 255) === 255) {
      return `#${channels.join("")}`;
    }

    return `#${[...channels, Math.round(color.a * 255).toString(16).padStart(2, "0")].join("")}`;
  }


  static toErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  static toSolidPaint(color: SmpPluginTypes.RgbaInput, fallbackAlpha = 1): SolidPaint {
    const parsedAlpha = parseFloat(String(color.a ?? fallbackAlpha));
    const alpha = Number.isNaN(parsedAlpha) ? fallbackAlpha : parsedAlpha;
    return {
      type: "SOLID",
      color: {
        r: parseFloat(String(color.r ?? 0)) || 0,
        g: parseFloat(String(color.g ?? 0)) || 0,
        b: parseFloat(String(color.b ?? 0)) || 0,
      },
      opacity: alpha,
    };
  }

  static uint8ArrayToBase64(bytes: Uint8Array): string {
    const remainder = bytes.byteLength % 3;
    const mainLength = bytes.byteLength - remainder;
    let result = "";

    for (let index = 0; index < mainLength; index += 3) {
      const chunk = (bytes[index] << 16) | (bytes[index + 1] << 8) | bytes[index + 2];
      result += SMP_BASE64_ALPHABET[(chunk & 16515072) >> 18];
      result += SMP_BASE64_ALPHABET[(chunk & 258048) >> 12];
      result += SMP_BASE64_ALPHABET[(chunk & 4032) >> 6];
      result += SMP_BASE64_ALPHABET[chunk & 63];
    }

    if (remainder === 1) {
      const chunk = bytes[mainLength];
      result += `${SMP_BASE64_ALPHABET[(chunk & 252) >> 2]}${SMP_BASE64_ALPHABET[(chunk & 3) << 4]}==`;
    } else if (remainder === 2) {
      const chunk = (bytes[mainLength] << 8) | bytes[mainLength + 1];
      result += `${SMP_BASE64_ALPHABET[(chunk & 64512) >> 10]}${SMP_BASE64_ALPHABET[(chunk & 1008) >> 4]}${SMP_BASE64_ALPHABET[(chunk & 15) << 2]}=`;
    }

    return result;
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static _randomString(length: number): string {
    return range(length)
      .map(() => SMP_RANDOM_ALPHABET[randomInt(SMP_RANDOM_ALPHABET.length)])
      .join("");
  }
}
