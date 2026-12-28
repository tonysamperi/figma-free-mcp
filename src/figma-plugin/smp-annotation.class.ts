/// <reference types="@figma/plugin-typings" />

import type { SmpPluginTypes } from "./smp-plugin-types.namespace";
import { SmpNodeResolver } from "./smp-node-resolver.class";
import { SmpPluginUtils } from "./smp-plugin-utils.class";

export class SmpAnnotation {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static async setAnnotation(
    params?: SmpPluginTypes.SetAnnotationParams,
  ): Promise<Record<string, unknown>> {
    try {
      const node = await SmpNodeResolver.requireAnnotatableNode(params?.nodeId ?? "");
      const annotation = this._createAnnotation(params);
      node.annotations = [annotation];
      return {
        success: !0,
        nodeId: node.id,
        name: node.name,
        annotations: node.annotations,
      };
    } catch (error) {
      return { success: !1, error: SmpPluginUtils.toErrorMessage(error) };
    }
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static _createAnnotation(
    params?: SmpPluginTypes.SetAnnotationParams,
  ): Annotation {
    return {
      labelMarkdown: params?.labelMarkdown ?? "",
      ...(params?.categoryId ? { categoryId: params.categoryId } : {}),
      ...(params?.properties?.length ? { properties: [...params.properties] } : {}),
    };
  }
}
