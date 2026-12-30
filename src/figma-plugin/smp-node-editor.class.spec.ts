import assert from "node:assert/strict";
import {afterEach, describe, it} from "node:test";
//
import {SmpNodeEditor} from "./smp-node-editor.class.js";

const SAMPLE_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h24v24H0z"/></svg>';

type FakeNode = {
    id: string;
    name: string;
    type: string;
    exportAsync?: (settings: Record<string, unknown>) => Promise<unknown>;
};

const originalFigma = (globalThis as { figma?: unknown }).figma;

function mockFigma(nodes: Map<string, FakeNode>): void {
    (globalThis as { figma?: unknown }).figma = {
        getNodeByIdAsync: async (id: string) => nodes.get(id) ?? null
    };
}

describe("SmpNodeEditor exports", () => {
    afterEach(() => {
        if (originalFigma === undefined) delete (globalThis as { figma?: unknown }).figma;
        else (globalThis as { figma?: unknown }).figma = originalFigma;
    });

    it("exports a single node as SVG string without scale constraints", async () => {
        const calls: Record<string, unknown>[] = [];
        mockFigma(new Map([
            ["1:2", {
                id: "1:2",
                name: "Icon/Home",
                type: "VECTOR",
                exportAsync: async (settings) => {
                    calls.push(settings);
                    return SAMPLE_SVG;
                }
            }]
        ]));

        const result = await SmpNodeEditor.exportNodeAsImage({nodeId: "1:2", format: "SVG", scale: 2});

        assert.deepEqual(calls, [{format: "SVG_STRING"}]);
        assert.deepEqual(result, {
            nodeId: "1:2",
            format: "SVG",
            scale: 2,
            mimeType: "image/svg+xml",
            svg: SAMPLE_SVG
        });
    });

    it("exports PNG with scale constraint and PDF without constraint", async () => {
        const calls: Record<string, unknown>[] = [];
        mockFigma(new Map([
            ["1:3", {
                id: "1:3",
                name: "Card",
                type: "FRAME",
                exportAsync: async (settings) => {
                    calls.push(settings);
                    return new Uint8Array([1, 2, 3]);
                }
            }]
        ]));

        const png = await SmpNodeEditor.exportNodeAsImage({nodeId: "1:3", format: "PNG", scale: 2});
        const pdf = await SmpNodeEditor.exportNodeAsImage({nodeId: "1:3", format: "PDF", scale: 2});

        assert.deepEqual(calls, [
            {format: "PNG", constraint: {type: "SCALE", value: 2}},
            {format: "PDF"}
        ]);
        assert.equal(png.mimeType, "image/png");
        assert.equal(png.imageData, "AQID");
        assert.equal(pdf.mimeType, "application/pdf");
        assert.equal(pdf.imageData, "AQID");
    });

    it("exports multiple nodes as SVG in bulk and isolates per-node errors", async () => {
        mockFigma(new Map([
            ["1:2", {
                id: "1:2",
                name: "Icon/Home",
                type: "VECTOR",
                exportAsync: async () => SAMPLE_SVG
            }]
        ]));

        const result = await SmpNodeEditor.exportNodesAsSvg(["1:2", "999:999"]);

        assert.deepEqual(result, {
            totalCount: 2,
            successCount: 1,
            errorCount: 1,
            results: [
                {nodeId: "1:2", name: "Icon/Home", svg: SAMPLE_SVG},
                {nodeId: "999:999", error: "Node not found with ID: 999:999"}
            ]
        });
    });

    it("previews and applies instance property changes with dryRun support", async () => {
        let applied: Record<string, string | boolean> | null = null;
        mockFigma(new Map([
            ["10:1", {
                id: "10:1",
                name: "Button",
                type: "INSTANCE",
                componentProperties: {
                    State: {type: "VARIANT", value: "Default"},
                    Disabled: {type: "BOOLEAN", value: false}
                },
                setProperties: (props: Record<string, string | boolean>) => {
                    applied = props;
                }
            } as unknown as FakeNode]
        ]));

        const preview = await SmpNodeEditor.setInstanceProperties({
            instanceNodeId: "10:1",
            properties: {State: "Hover", Disabled: false},
            dryRun: true
        });
        assert.equal(applied, null);
        assert.deepEqual(preview, {
            dryRun: true,
            instanceId: "10:1",
            instanceName: "Button",
            changes: [
                {property: "State", from: "Default", to: "Hover", changed: true},
                {property: "Disabled", from: false, to: false, changed: false}
            ],
            wouldApplyCount: 1
        });

        const result = await SmpNodeEditor.setInstanceProperties({
            instanceNodeId: "10:1",
            properties: {State: "Hover", Disabled: false}
        });
        assert.deepEqual(applied, {State: "Hover", Disabled: false});
        assert.equal(result.dryRun, false);
        assert.equal(result.appliedCount, 1);

        await assert.rejects(
            () => SmpNodeEditor.setInstanceProperties({instanceNodeId: "10:1", properties: {Unknown: "X"}}),
            /Unknown property "Unknown"/
        );
    });

    it("previews and executes swapInstanceComponent with dryRun support", async () => {
        let swappedTo: string | null = null;
        const target = {id: "20:2", name: "Icon/B", type: "COMPONENT"} as FakeNode;
        const instance = {
            id: "20:1",
            name: "Icon",
            type: "INSTANCE",
            getMainComponentAsync: async () => ({id: "20:0", name: "Icon/A"}),
            swapComponent: (component: FakeNode) => {
                swappedTo = component.id;
            }
        } as unknown as FakeNode;
        mockFigma(new Map([
            ["20:1", instance],
            ["20:2", target]
        ]));

        const preview = await SmpNodeEditor.swapInstanceComponent({
            instanceNodeId: "20:1",
            componentId: "20:2",
            dryRun: true
        });
        assert.equal(swappedTo, null);
        assert.deepEqual(preview, {
            dryRun: true,
            instanceId: "20:1",
            instanceName: "Icon",
            componentId: "20:2",
            componentName: "Icon/B",
            fromComponent: {id: "20:0", name: "Icon/A"},
            toComponent: {id: "20:2", name: "Icon/B"},
            wouldSwap: true
        });

        const applied = await SmpNodeEditor.swapInstanceComponent({
            instanceNodeId: "20:1",
            componentId: "20:2"
        });
        assert.equal(swappedTo, "20:2");
        assert.equal(applied.dryRun, false);
        assert.equal(applied.wouldSwap, true);
    });
});
