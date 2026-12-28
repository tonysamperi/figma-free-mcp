/// <reference types="@figma/plugin-typings" />

import { invariant, pick } from "es-toolkit";
import { SmpNodeResolver } from "./smp-node-resolver.class";
import type { SmpPluginTypes } from "./smp-plugin-types.namespace";

type SmpLayoutNode = FrameNode | ComponentNode | ComponentSetNode | InstanceNode;
type SmpPaddingKey = "paddingTop" | "paddingRight" | "paddingBottom" | "paddingLeft";
type SmpSizingAxis = "Horizontal" | "Vertical";

const SMP_AUTO_LAYOUT_TYPES = ["FRAME", "COMPONENT", "COMPONENT_SET", "INSTANCE"] as const;
const SMP_PADDING_KEYS = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"] as const;
const SMP_PRIMARY_AXIS_ALIGN = new Set<string>(["MIN", "MAX", "CENTER", "SPACE_BETWEEN"]);
const SMP_COUNTER_AXIS_ALIGN = new Set<string>(["MIN", "MAX", "CENTER", "BASELINE"]);
const SMP_LAYOUT_SIZING = new Set<string>(["FIXED", "HUG", "FILL"]);
const SMP_HUG_TYPES = new Set<string>(["FRAME", "TEXT"]);

export class SmpAutoLayout {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static async setAxisAlign(params?: SmpPluginTypes.AxisAlignParams) {
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = (await SmpNodeResolver.requireAutoLayoutNode(
      params.nodeId,
      "axis alignment",
    )) as SmpLayoutNode;
    this._setAxisAlignment(node, params);

    return {
      id: node.id,
      name: node.name,
      primaryAxisAlignItems: node.primaryAxisAlignItems,
      counterAxisAlignItems: node.counterAxisAlignItems,
      layoutMode: node.layoutMode,
    };
  }

  static async setItemSpacing(params?: SmpPluginTypes.ItemSpacingParams) {
    invariant(
      params?.itemSpacing !== undefined || params?.counterAxisSpacing !== undefined,
      "At least one of itemSpacing or counterAxisSpacing must be provided",
    );

    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = (await SmpNodeResolver.requireAutoLayoutNode(
      params.nodeId,
      "item spacing",
    )) as SmpLayoutNode;
    this._setSpacingValues(node, params);

    return {
      id: node.id,
      name: node.name,
      itemSpacing: node.itemSpacing || undefined,
      counterAxisSpacing: node.counterAxisSpacing || undefined,
      layoutMode: node.layoutMode,
      layoutWrap: node.layoutWrap,
    };
  }

  static async setLayoutMode(params?: SmpPluginTypes.LayoutModeParams) {
    const { nodeId, layoutMode = "NONE", layoutWrap = "NO_WRAP" } = params ?? {};
    const node = await SmpNodeResolver.requireNode(nodeId);
    invariant(
      SMP_AUTO_LAYOUT_TYPES.includes(node.type as (typeof SMP_AUTO_LAYOUT_TYPES)[number]),
      `Node type ${node.type} does not support layoutMode`,
    );

    const layoutNode = node as SmpLayoutNode;
    layoutNode.layoutMode = layoutMode;
    if (layoutMode !== "NONE") layoutNode.layoutWrap = layoutWrap;

    return {
      id: layoutNode.id,
      name: layoutNode.name,
      layoutMode: layoutNode.layoutMode,
      layoutWrap: layoutNode.layoutWrap,
    };
  }

  static async setLayoutSizing(params?: SmpPluginTypes.LayoutSizingParams) {
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = (await SmpNodeResolver.requireAutoLayoutNode(
      params.nodeId,
      "layout sizing",
    )) as SmpLayoutNode;

    this._applySizing(node, "Horizontal", params?.layoutSizingHorizontal);
    this._applySizing(node, "Vertical", params?.layoutSizingVertical);

    return {
      id: node.id,
      name: node.name,
      layoutSizingHorizontal: node.layoutSizingHorizontal,
      layoutSizingVertical: node.layoutSizingVertical,
      layoutMode: node.layoutMode,
    };
  }

  static async setPadding(params?: SmpPluginTypes.PaddingParams) {
    invariant(params?.nodeId, "Missing nodeId parameter");
    const node = (await SmpNodeResolver.requireAutoLayoutNode(
      params.nodeId,
      "padding",
    )) as SmpLayoutNode;
    this._setPaddingValues(node, params);

    return {
      id: node.id,
      name: node.name,
      paddingTop: node.paddingTop,
      paddingRight: node.paddingRight,
      paddingBottom: node.paddingBottom,
      paddingLeft: node.paddingLeft,
    };
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static _applySizing(
    node: SmpLayoutNode,
    axis: SmpSizingAxis,
    value?: "FIXED" | "HUG" | "FILL",
  ): void {
    if (value === undefined) return;

    invariant(
      SMP_LAYOUT_SIZING.has(value),
      `Invalid layoutSizing${axis} value. Must be one of: FIXED, HUG, FILL`,
    );
    invariant(
      value !== "HUG" || SMP_HUG_TYPES.has(node.type),
      "HUG sizing is only valid on auto-layout frames and text nodes",
    );
    invariant(
      value !== "FILL" || this._hasAutoLayoutParent(node),
      "FILL sizing is only valid on auto-layout children",
    );

    node[`layoutSizing${axis}`] = value;
  }

  private static _hasAutoLayoutParent(node: SceneNode): boolean {
    return Boolean(
      node.parent && "layoutMode" in node.parent && node.parent.layoutMode !== "NONE",
    );
  }

  private static _setAxisAlignment(
    node: SmpLayoutNode,
    params?: SmpPluginTypes.AxisAlignParams,
  ): void {
    const { primaryAxisAlignItems, counterAxisAlignItems } = params ?? {};
    if (primaryAxisAlignItems !== undefined) {
      invariant(
        SMP_PRIMARY_AXIS_ALIGN.has(primaryAxisAlignItems),
        "Invalid primaryAxisAlignItems value. Must be one of: MIN, MAX, CENTER, SPACE_BETWEEN",
      );
      node.primaryAxisAlignItems = primaryAxisAlignItems;
    }

    if (counterAxisAlignItems !== undefined) {
      invariant(
        SMP_COUNTER_AXIS_ALIGN.has(counterAxisAlignItems),
        "Invalid counterAxisAlignItems value. Must be one of: MIN, MAX, CENTER, BASELINE",
      );
      invariant(
        counterAxisAlignItems !== "BASELINE" || node.layoutMode === "HORIZONTAL",
        "BASELINE alignment is only valid for horizontal auto-layout frames",
      );
      node.counterAxisAlignItems = counterAxisAlignItems;
    }
  }

  private static _setPaddingValues(
    node: SmpLayoutNode,
    params?: SmpPluginTypes.PaddingParams,
  ): void {
    const values = pick((params ?? {}) as SmpPluginTypes.PaddingParams, SMP_PADDING_KEYS);
    (Object.entries(values) as Array<[SmpPaddingKey, number | undefined]>).forEach(
      ([key, value]) => {
        if (value !== undefined) node[key] = value;
      },
    );
  }

  private static _setSpacingValues(
    node: SmpLayoutNode,
    params?: SmpPluginTypes.ItemSpacingParams,
  ): void {
    const { itemSpacing, counterAxisSpacing } = params ?? {};
    if (itemSpacing !== undefined) {
      invariant(typeof itemSpacing === "number", "Item spacing must be a number");
      node.itemSpacing = itemSpacing;
    }

    if (counterAxisSpacing !== undefined) {
      invariant(typeof counterAxisSpacing === "number", "Counter axis spacing must be a number");
      invariant(
        node.layoutWrap === "WRAP",
        "Counter axis spacing can only be set on frames with layoutWrap set to WRAP",
      );
      node.counterAxisSpacing = counterAxisSpacing;
    }
  }
}
