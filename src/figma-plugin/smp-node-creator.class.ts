/// <reference types="@figma/plugin-typings" />

import { invariant } from "es-toolkit";
import { SmpNodeResolver } from "./smp-node-resolver.class";
import { SmpPluginUtils } from "./smp-plugin-utils.class";
import { SmpSetCharacters } from "./smp-set-characters.class";
import type { SmpPluginTypes } from "./smp-plugin-types.namespace";

const SMP_FONT_STYLES = {
  100: "Thin",
  200: "Extra Light",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "Semi Bold",
  700: "Bold",
  800: "Extra Bold",
  900: "Black",
} as const;

export class SmpNodeCreator {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static async cloneNode(params?: SmpPluginTypes.CloneNodeParams): Promise<unknown> {
    const nodeId = params?.nodeId ?? "";
    const node = await SmpNodeResolver.requireNode(nodeId);
    const clone = node.clone();
    this._setClonePosition(clone, params?.x, params?.y);
    this._appendClone(node, clone);
    return {
      id: clone.id,
      name: clone.name,
      x: "x" in clone ? clone.x : undefined,
      y: "y" in clone ? clone.y : undefined,
      width: "width" in clone ? clone.width : undefined,
      height: "height" in clone ? clone.height : undefined,
    };
  }

  static async createComponentFromNode(params?: SmpPluginTypes.NodeParams): Promise<unknown> {
    const node = await SmpNodeResolver.requireNode(params?.nodeId);
    invariant(node.type !== "COMPONENT", `Node is already a component: ${params?.nodeId ?? ""}`);
    try {
      const component = figma.createComponentFromNode(node);
      return {
        id: component.id,
        name: component.name,
        type: component.type,
        x: component.x,
        y: component.y,
        width: component.width,
        height: component.height,
      };
    } catch (error) {
      throw new Error(`Error creating component from node: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  static async createComponentInstance(params?: SmpPluginTypes.ComponentInstanceParams): Promise<unknown> {
    const componentKey = params?.componentKey;
    const componentId = params?.componentId;
    invariant(componentKey || componentId, "Missing componentKey or componentId parameter. Use componentId for local components (from get_local_components), or componentKey for published library components.");
    try {
      const component = componentId
        ? await SmpNodeResolver.requireComponentNode(componentId)
        : await figma.importComponentByKeyAsync(componentKey ?? "");
      const instance = component.createInstance();
      instance.x = params?.x ?? 0;
      instance.y = params?.y ?? 0;
      await SmpNodeResolver.appendToParent(instance, params?.parentId);
      const mainComponent = await instance.getMainComponentAsync();
      return {
        id: instance.id,
        name: instance.name,
        x: instance.x,
        y: instance.y,
        width: instance.width,
        height: instance.height,
        mainComponentId: mainComponent?.id,
      };
    } catch (error) {
      throw new Error(`Error creating component instance: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  static async createFrame(params?: SmpPluginTypes.FrameParams): Promise<unknown> {
    const frame = figma.createFrame();
    frame.x = params?.x ?? 0;
    frame.y = params?.y ?? 0;
    frame.resize(params?.width ?? 100, params?.height ?? 100);
    frame.name = params?.name ?? "Frame";
    try {
      await SmpNodeResolver.appendToParent(frame, params?.parentId);
      this._applyFrameLayout(frame, params);
      this._applyFrameAppearance(frame, params);
      return {
        id: frame.id, name: frame.name, x: frame.x, y: frame.y,
        width: frame.width, height: frame.height, fills: frame.fills,
        strokes: frame.strokes, strokeWeight: frame.strokeWeight,
        layoutMode: frame.layoutMode, layoutWrap: frame.layoutWrap,
        parentId: frame.parent?.id,
      };
    } catch (error) {
      frame.remove();
      throw new Error(`Error creating frame: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  static async createNodeFromSvg(params?: SmpPluginTypes.SvgParams): Promise<unknown> {
    const svg = params?.svg?.trim();
    invariant(svg?.startsWith("<svg") && svg.includes("</svg>"), "Invalid SVG markup");
    const node = figma.createNodeFromSvg(svg!);
    node.name = params?.name ?? "SVG";
    node.x = params?.x ?? 0;
    node.y = params?.y ?? 0;
    if (params?.width !== undefined && params?.height !== undefined) {
      node.resize(params.width, params.height);
    }

    try {
      await SmpNodeResolver.appendToParent(node, params?.parentId);
      return {
        id: node.id,
        name: node.name,
        type: node.type,
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
        parentId: node.parent?.id,
      };
    } catch (error) {
      node.remove();
      throw new Error(`Error creating node from SVG: ${SmpPluginUtils.toErrorMessage(error)}`);
    }
  }

  static async createRectangle(params?: SmpPluginTypes.RectangleParams): Promise<unknown> {
    const rect = figma.createRectangle();
    rect.x = params?.x ?? 0;
    rect.y = params?.y ?? 0;
    rect.resize(params?.width ?? 100, params?.height ?? 100);
    rect.name = params?.name ?? "Rectangle";
    await SmpNodeResolver.appendToParent(rect, params?.parentId);
    return {
      id: rect.id,
      name: rect.name,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      parentId: rect.parent?.id,
    };
  }

  static async createSection(params?: SmpPluginTypes.RectangleParams): Promise<unknown> {
    const section = figma.createSection();
    section.name = params?.name ?? "Section";
    section.x = params?.x ?? 0;
    section.y = params?.y ?? 0;
    section.resizeWithoutConstraints(params?.width ?? 100, params?.height ?? 100);
    return {
      id: section.id,
      name: section.name,
      x: section.x,
      y: section.y,
      width: section.width,
      height: section.height,
    };
  }

  static async createText(params?: SmpPluginTypes.TextParams): Promise<unknown> {
    const textNode = figma.createText();
    textNode.x = params?.x ?? 0;
    textNode.y = params?.y ?? 0;
    const text = params?.text ?? "Text";
    textNode.name = params?.name || text;
    await this._applyTextFont(textNode, params?.fontSize ?? 14, params?.fontWeight ?? 400);
    await SmpSetCharacters.setCharacters(textNode, text);
    textNode.fills = [SmpPluginUtils.toSolidPaint(params?.fontColor ?? { r: 0, g: 0, b: 0, a: 1 })];
    await SmpNodeResolver.appendToParent(textNode, params?.parentId);
    return {
      id: textNode.id,
      name: textNode.name,
      x: textNode.x,
      y: textNode.y,
      width: textNode.width,
      height: textNode.height,
      characters: textNode.characters,
      fontSize: textNode.fontSize,
      fontWeight: params?.fontWeight ?? 400,
      fontColor: params?.fontColor ?? { r: 0, g: 0, b: 0, a: 1 },
      fontName: textNode.fontName,
      fills: textNode.fills,
      parentId: textNode.parent?.id,
    };
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static _appendClone(original: SceneNode, clone: SceneNode): void {
    const parent = original.parent;
    if (parent && "appendChild" in parent) {
      (parent as ChildrenMixin).appendChild(clone);
      return;
    }
    figma.currentPage.appendChild(clone);
  }

  private static _applyFrameAppearance(frame: FrameNode, params?: SmpPluginTypes.FrameParams): void {
    if (params?.fillColor) {
      frame.fills = [SmpPluginUtils.toSolidPaint(params.fillColor)];
    }
    if (params?.strokeColor) {
      frame.strokes = [SmpPluginUtils.toSolidPaint(params.strokeColor)];
    }
    if (params?.strokeWeight !== undefined) {
      frame.strokeWeight = params.strokeWeight;
    }
  }

  private static _applyFrameLayout(frame: FrameNode, params?: SmpPluginTypes.FrameParams): void {
    const layoutMode = params?.layoutMode ?? "NONE";
    if (layoutMode === "NONE") return;
    frame.layoutMode = layoutMode;
    frame.layoutWrap = params?.layoutWrap ?? "NO_WRAP";
    frame.paddingTop = params?.paddingTop ?? 10;
    frame.paddingRight = params?.paddingRight ?? 10;
    frame.paddingBottom = params?.paddingBottom ?? 10;
    frame.paddingLeft = params?.paddingLeft ?? 10;
    frame.primaryAxisAlignItems = params?.primaryAxisAlignItems ?? "MIN";
    frame.counterAxisAlignItems = params?.counterAxisAlignItems ?? "MIN";
    frame.layoutSizingHorizontal = params?.layoutSizingHorizontal ?? "FIXED";
    frame.layoutSizingVertical = params?.layoutSizingVertical ?? "FIXED";
    frame.itemSpacing = params?.itemSpacing ?? 0;
  }

  private static async _applyTextFont(textNode: TextNode, fontSize: number, fontWeight: number): Promise<void> {
    const fontStyle = this._getFontStyle(fontWeight);
    try {
      await figma.loadFontAsync({ family: "Inter", style: fontStyle });
      textNode.fontName = { family: "Inter", style: fontStyle };
      textNode.fontSize = Number(fontSize);
    } catch (error) {
      console.error("Error setting font size", error);
    }
  }

  private static _getFontStyle(weight: number): string {
    return SMP_FONT_STYLES[weight as keyof typeof SMP_FONT_STYLES] ?? "Regular";
  }

  private static _setClonePosition(clone: SceneNode, x?: number, y?: number): void {
    if (x === undefined || y === undefined) return;
    invariant("x" in clone && "y" in clone, "Cloned node does not support position");
    clone.x = x;
    clone.y = y;
  }
}
