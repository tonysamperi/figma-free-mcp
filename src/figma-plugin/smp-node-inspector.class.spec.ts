import assert from "node:assert/strict";
import {afterEach, describe, it} from "node:test";
//
import {SmpNodeInspector} from "./smp-node-inspector.class.js";

const originalFigma = (globalThis as { figma?: unknown }).figma;

describe("SmpNodeInspector.findComponent", () => {
    afterEach(() => {
        if (originalFigma === undefined) delete (globalThis as { figma?: unknown }).figma;
        else (globalThis as { figma?: unknown }).figma = originalFigma;
    });

    it("finds component sets and standalone components with property definitions while skipping variant children definitions", async () => {
        const variantChild = {
            id: "1:11",
            name: "State=Default",
            type: "COMPONENT",
            key: "var-key-1",
            parent: {type: "COMPONENT_SET"},
            get componentPropertyDefinitions(): never {
                throw new Error("Should not access componentPropertyDefinitions on variant child");
            }
        };
        const componentSet = {
            id: "1:10",
            name: "Button/Primary",
            type: "COMPONENT_SET",
            key: "set-key-1",
            parent: {type: "PAGE"},
            componentPropertyDefinitions: {
                State: {type: "VARIANT", defaultValue: "Default", variantOptions: ["Default", "Hover"]}
            },
            children: [variantChild]
        };
        const standalone = {
            id: "1:20",
            name: "Icon/Button",
            type: "COMPONENT",
            key: "comp-key-1",
            parent: {type: "PAGE"},
            componentPropertyDefinitions: {
                Label: {type: "TEXT", defaultValue: "Go"}
            }
        };
        const other = {
            id: "1:30",
            name: "Card",
            type: "COMPONENT",
            key: "comp-key-2",
            parent: {type: "PAGE"},
            componentPropertyDefinitions: {}
        };

        (globalThis as { figma?: unknown }).figma = {
            root: {
                children: [
                    {
                        name: "Components",
                        loadAsync: async () => {},
                        findAllWithCriteria: () => [componentSet, variantChild, standalone, other]
                    }
                ]
            }
        };

        const result = await SmpNodeInspector.findComponent({query: "button"});

        assert.equal(result.totalMatches, 2);
        assert.deepEqual(result.components, [
            {
                id: "1:10",
                name: "Button/Primary",
                type: "COMPONENT_SET",
                key: "set-key-1",
                pageName: "Components",
                propertyDefinitions: {
                    State: {type: "VARIANT", defaultValue: "Default", variantOptions: ["Default", "Hover"]}
                },
                variants: [{id: "1:11", name: "State=Default", key: "var-key-1"}]
            },
            {
                id: "1:20",
                name: "Icon/Button",
                type: "COMPONENT",
                key: "comp-key-1",
                pageName: "Components",
                propertyDefinitions: {
                    Label: {type: "TEXT", defaultValue: "Go"}
                }
            }
        ]);

        const allVariantResult = await SmpNodeInspector.findComponent({query: "State=Default"});
        assert.equal(allVariantResult.totalMatches, 1);
        assert.deepEqual(allVariantResult.components[0]?.propertyDefinitions, {});
    });
});
