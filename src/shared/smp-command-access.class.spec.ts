import assert from "node:assert/strict";
import {describe, it} from "node:test";
//
import {SmpCommandNames} from "../figma-plugin/smp-command-names.enum.js";
import {SmpAccess} from "./smp-access.namespace.js";
import {SmpCommandAccess} from "./smp-command-access.class.js";

describe("SmpCommandAccess", () => {
    it("allows read-only commands for R sessions", () => {
        assert.equal(SmpCommandAccess.isAllowed(SmpCommandNames.GET_SELECTION, SmpAccess.ROLES.READ_ONLY), true);
        assert.equal(SmpCommandAccess.isAllowed(SmpCommandNames.EXPORT_NODE_AS_IMAGE, SmpAccess.ROLES.READ_ONLY), true);
        assert.equal(SmpCommandAccess.isAllowed(SmpCommandNames.EXPORT_NODES_AS_SVG, SmpAccess.ROLES.READ_ONLY), true);
        assert.equal(SmpCommandAccess.isAllowed(SmpCommandNames.FIND_COMPONENT, SmpAccess.ROLES.READ_ONLY), true);
    });

    it("blocks editing commands for R sessions", () => {
        assert.equal(SmpCommandAccess.isAllowed(SmpCommandNames.SET_FILL_COLOR, SmpAccess.ROLES.READ_ONLY), false);
        assert.equal(SmpCommandAccess.isAllowed(SmpCommandNames.SET_INSTANCE_PROPERTIES, SmpAccess.ROLES.READ_ONLY), false);
        assert.equal(SmpCommandAccess.isAllowed(SmpCommandNames.SWAP_INSTANCE_COMPONENT, SmpAccess.ROLES.READ_ONLY), false);
    });

    it("allows editing commands for RW sessions", () => {
        assert.equal(SmpCommandAccess.isAllowed(SmpCommandNames.SET_FILL_COLOR, SmpAccess.ROLES.READ_WRITE), true);
    });
});