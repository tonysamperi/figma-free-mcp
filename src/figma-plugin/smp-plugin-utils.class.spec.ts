import assert from "node:assert/strict";
import {describe, it} from "node:test";
//
import {SMP_CHANNEL_CACHE_TTL_MS} from "./smp-figma-plugin.const";
import {SmpPluginUtils} from "./smp-plugin-utils.class";

describe("SmpPluginUtils channel cache", () => {
  it("keeps a channel until its cache expires", () => {
    const now = SMP_CHANNEL_CACHE_TTL_MS * 3;
    const createdAt = now - SMP_CHANNEL_CACHE_TTL_MS + 1;

    assert.deepEqual(SmpPluginUtils.resolveChannelCache("existing-channel", createdAt, now), {
      channel: "existing-channel",
      createdAt,
    });
  });

  it("generates a new channel after the cache expires", () => {
    const now = SMP_CHANNEL_CACHE_TTL_MS * 3;
    const result = SmpPluginUtils.resolveChannelCache("expired-channel", now - SMP_CHANNEL_CACHE_TTL_MS, now);

    assert.notEqual(result.channel, "expired-channel");
    assert.equal(result.createdAt, now);
  });

  it("starts expiry for an existing channel without a creation date", () => {
    const now = SMP_CHANNEL_CACHE_TTL_MS * 3;

    assert.deepEqual(SmpPluginUtils.resolveChannelCache("existing-channel", 0, now), {
      channel: "existing-channel",
      createdAt: now,
    });
  });
});