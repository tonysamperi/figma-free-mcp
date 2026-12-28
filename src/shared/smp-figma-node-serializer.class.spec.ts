import assert from "node:assert/strict";
import {describe, it} from "node:test";
//
import {SmpFigmaNodeSerializer} from "./smp-figma-node-serializer.class.js";

describe("SmpFigmaNodeSerializer", () => {
  it("filters vector nodes recursively and preserves the remaining node structure", () => {
    const result = SmpFigmaNodeSerializer.filterFigmaNode({
      id: "parent",
      name: "Parent",
      type: "FRAME",
      children: [
        {id: "vector", name: "Vector", type: "VECTOR"},
        {id: "text", name: "Label", type: "TEXT", characters: "Hello"},
      ],
    });

    assert.deepEqual(result, {
      id: "parent",
      name: "Parent",
      type: "FRAME",
      children: [{id: "text", name: "Label", type: "TEXT", characters: "Hello"}],
    });
  });

  it("removes internal paint fields and serialises solid and gradient colours", () => {
    const input = {
      id: "shape",
      name: "Shape",
      type: "RECTANGLE",
      fills: [
        {
          type: "GRADIENT_LINEAR",
          imageRef: "internal-image-ref",
          boundVariables: {color: "variable"},
          gradientStops: [{position: 0, color: {r: 1, g: 0.5, b: 0, a: 1}, boundVariables: {color: "variable"}}],
        },
        {type: "SOLID", color: {r: 0, g: 0.25, b: 1, a: 0.5}},
      ],
      strokes: [{type: "SOLID", color: {r: 1, g: 1, b: 1}, boundVariables: {color: "variable"}}],
    };

    const result = SmpFigmaNodeSerializer.filterFigmaNode(input);

    assert.deepEqual(result, {
      id: "shape",
      name: "Shape",
      type: "RECTANGLE",
      fills: [
        {type: "GRADIENT_LINEAR", gradientStops: [{position: 0, color: "#ff8000"}]},
        {type: "SOLID", color: "#0040ff80"},
      ],
      strokes: [{type: "SOLID", color: "#ffffff"}],
    });
    assert.equal("imageRef" in input.fills[0], true);
  });

  it("returns null for invalid node values", () => {
    assert.equal(SmpFigmaNodeSerializer.filterFigmaNode(null), null);
    assert.equal(SmpFigmaNodeSerializer.filterFigmaNode({id: "vector", type: "VECTOR"}), null);
  });
});