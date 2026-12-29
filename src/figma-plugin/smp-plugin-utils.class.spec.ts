import assert from "node:assert/strict";
import {describe, it} from "node:test";
//
import {SmpPluginUtils} from "./smp-plugin-utils.class";

describe("SmpPluginUtils document identity", () => {
  it("keeps an existing document ID", () => {
    assert.equal(SmpPluginUtils.resolveDocumentId("saved-document-id"), "saved-document-id");
  });

  it("creates an ID for a document without one", () => {
    assert.match(SmpPluginUtils.generateDocumentId(), /^[a-z0-9]+$/);
  });
});