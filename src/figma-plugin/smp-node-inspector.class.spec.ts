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
            description: "Default variant state",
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
            description: "Primary action button",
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
            description: "Button icon",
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
            description: "Content card",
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
                description: "Primary action button",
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
                description: "Button icon",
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

        const componentSetDescriptionResult = await SmpNodeInspector.findComponent({query: "primary action"});
        assert.deepEqual(componentSetDescriptionResult.components.map(({id}) => id), ["1:10"]);
        assert.equal(componentSetDescriptionResult.components[0]?.description, "Primary action button");
    });

    it("finds components by description and ranks name matches first", async () => {
        const pricingCard = {
            id: "2:10",
            name: "Card",
            description: "Pricing card used to present subscription plans",
            type: "COMPONENT",
            key: "card-key",
            parent: {type: "PAGE"},
            componentPropertyDefinitions: {}
        };
        const pricingBadge = {
            id: "2:20",
            name: "Pricing Badge",
            description: "Label for a subscription plan",
            type: "COMPONENT",
            key: "badge-key",
            parent: {type: "PAGE"},
            componentPropertyDefinitions: {}
        };

        (globalThis as { figma?: unknown }).figma = {
            root: {
                children: [
                    {
                        name: "Components",
                        loadAsync: async () => {},
                        findAllWithCriteria: () => [pricingCard, pricingBadge]
                    }
                ]
            }
        };

        const result = await SmpNodeInspector.findComponent({query: "PRICING"});

        assert.equal(result.totalMatches, 2);
        assert.deepEqual(result.components.map(({id}) => id), ["2:20", "2:10"]);
        assert.equal(result.components[1]?.description, "Pricing card used to present subscription plans");
    });
});
