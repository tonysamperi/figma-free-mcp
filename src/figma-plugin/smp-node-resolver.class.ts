/// <reference types="@figma/plugin-typings" />

import { invariant } from "es-toolkit";

type SmpAutoLayoutNode = SceneNode & AutoLayoutMixin;

export class SmpNodeResolver {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static appendToParent(node: SceneNode, parentId?: string): Promise<void> {
    return this._appendToParent(node, parentId);
  }

  static async requireAnnotatableNode(nodeId: string): Promise<SceneNode & AnnotationsMixin> {
    const node = await this.requireNode(nodeId);
    invariant("annotations" in node, `Node type ${node.type} does not support annotations`);
    return node as SceneNode & AnnotationsMixin;
  }

  static async requireAutoLayoutNode(
    nodeId: string,
    capability: string,
  ): Promise<SmpAutoLayoutNode> {
    const node = await this.requireNode(nodeId);
    const supportedTypes = ["FRAME", "COMPONENT", "COMPONENT_SET", "INSTANCE"];
    invariant(
      supportedTypes.includes(node.type),
      `Node type ${node.type} does not support ${capability}`,
    );
    const layoutNode = node as SmpAutoLayoutNode;
    invariant(
      layoutNode.layoutMode !== "NONE",
      `${capability} can only be set on auto-layout frames (layoutMode must not be NONE)`,
    );
    return layoutNode;
  }

  static async requireComponentNode(nodeId: string): Promise<ComponentNode> {
    const node = await this.requireNode(nodeId);
    invariant(node.type === "COMPONENT", `Node ${nodeId} is not a COMPONENT (got type: ${node.type})`);
    return node;
  }

  static async requireConnectorNode(nodeId: string): Promise<ConnectorNode> {
    const node = await this.requireNode(nodeId);
    invariant(node.type === "CONNECTOR", `Node is not a connector: ${nodeId}`);
    return node;
  }

  static async requireContainerNode(nodeId: string): Promise<ChildrenMixin & SceneNode> {
    const node = await this.requireNode(nodeId);
    invariant("appendChild" in node, `Parent node does not support children: ${nodeId}`);
    return node as ChildrenMixin & SceneNode;
  }

  static async requireCornerRadiusNode(nodeId: string): Promise<SceneNode & { cornerRadius: number }> {
    const node = await this.requireNode(nodeId);
    invariant("cornerRadius" in node, `Node does not support corner radius: ${nodeId}`);
    return node as SceneNode & { cornerRadius: number };
  }

  static async requireExportableNode(nodeId: string): Promise<SceneNode & ExportMixin> {
    const node = await this.requireNode(nodeId);
    invariant("exportAsync" in node, `Node does not support exporting: ${nodeId}`);
    return node as SceneNode & ExportMixin;
  }

  static async requireFillNode(nodeId: string): Promise<SceneNode & MinimalFillsMixin> {
    const node = await this.requireNode(nodeId);
    invariant("fills" in node, `Node does not support fills: ${nodeId}`);
    return node as SceneNode & MinimalFillsMixin;
  }

  static async requireInstanceNode(nodeId: string): Promise<InstanceNode> {
    const node = await this.requireNode(nodeId);
    invariant(node.type === "INSTANCE", `Node ${nodeId} is not an INSTANCE (got type: ${node.type})`);
    return node;
  }

  static async requireNode(nodeId?: string): Promise<SceneNode> {
    invariant(nodeId, "Missing nodeId parameter");
    const node = await figma.getNodeByIdAsync(nodeId);
    invariant(node, `Node not found with ID: ${nodeId}`);
    invariant(node.type !== "DOCUMENT" && node.type !== "PAGE", `Node not found with ID: ${nodeId}`);
    return node;
  }

  static async requirePositionableNode(nodeId: string): Promise<SceneNode & { x: number; y: number }> {
    const node = await this.requireNode(nodeId);
    invariant("x" in node && "y" in node, `Node does not support position: ${nodeId}`);
    return node as SceneNode & { x: number; y: number };
  }

  static async requireResizableNode(nodeId: string): Promise<SceneNode & { resize: (width: number, height: number) => void }> {
    const node = await this.requireNode(nodeId);
    invariant("resize" in node, `Node does not support resizing: ${nodeId}`);
    return node as SceneNode & { resize: (width: number, height: number) => void };
  }

  static async requireStrokeNode(nodeId: string): Promise<SceneNode & MinimalStrokesMixin> {
    const node = await this.requireNode(nodeId);
    invariant("strokes" in node, `Node does not support strokes: ${nodeId}`);
    return node as SceneNode & MinimalStrokesMixin;
  }

  static async requireTextNode(nodeId: string): Promise<TextNode> {
    const node = await this.requireNode(nodeId);
    invariant(node.type === "TEXT", `Node is not a text node: ${nodeId}`);
    return node;
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static async _appendToParent(node: SceneNode, parentId?: string): Promise<void> {
    const parent = parentId ? await this.requireContainerNode(parentId) : figma.currentPage;
    parent.appendChild(node);
  }
}
