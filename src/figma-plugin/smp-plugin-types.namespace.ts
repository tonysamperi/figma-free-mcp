/// <reference types="@figma/plugin-typings" />

import type { SmpProgressStatuses } from "./smp-progress-statuses.enum";
import type { SmpSmartMatchStrategies } from "./smp-smart-match-strategies.enum";
import type { SmpAccess } from "../shared/smp-access.namespace";

export namespace SmpPluginTypes {
  export type ColorComponent = number | string;

  export interface RgbaInput {
    r?: ColorComponent;
    g?: ColorComponent;
    b?: ColorComponent;
    a?: ColorComponent;
  }

  export interface SetCharactersOptions {
    fallbackFont?: FontName;
    smartStrategy?: SmpSmartMatchStrategies;
  }

  export interface FontRange {
    start: number;
    delimiter: string;
    family: string;
    style: string;
  }

  export interface ProgressPayload {
    error?: string;
    textNodes?: unknown[];
    totalNodes?: number;
    totalChunks?: number;
    currentChunk?: number;
    totalReplacements?: number;
    chunks?: number;
    chunkSize?: number;
    chunkResult?: unknown[];
    chunkResults?: unknown[];
    results?: unknown[];
    successCount?: number;
    failureCount?: number;
    nodesDeleted?: number;
    nodesFailed?: number;
    processedNodes?: number;
    textNodesFound?: number;
    completionsInChunks?: number;
    [key: string]: unknown;
  }

  export interface CommandProgressUpdate {
    type: "command_progress";
    commandId: string;
    commandType: string;
    status: SmpProgressStatuses;
    progress: number;
    totalItems: number;
    processedItems: number;
    message: string;
    timestamp: number;
    currentChunk?: number;
    totalChunks?: number;
    chunkSize?: number;
    payload?: ProgressPayload;
  }

  export type PluginUiMessage =
    | { type: "request-settings" }
    | { type: "update-settings"; serverPort?: number; soundsEnabled?: boolean }
    | { type: "notify"; message: string }
    | { type: "close-plugin" }
    | { type: "execute-command"; id: string; command: string; accessRole: SmpAccess.Role; params?: CommandParams };

  export interface NodeParams {
    nodeId: string;
  }

  export interface NodeIdsParams {
    nodeIds: string[];
  }

  export interface RectangleParams extends NodeParams {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    name?: string;
    parentId?: string;
  }

  export interface SvgParams {
    svg: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    name?: string;
    parentId?: string;
  }

  export interface FrameParams extends RectangleParams {
    fillColor?: RgbaInput;
    strokeColor?: RgbaInput;
    strokeWeight?: number;
    layoutMode?: "NONE" | "HORIZONTAL" | "VERTICAL";
    layoutWrap?: "NO_WRAP" | "WRAP";
    paddingTop?: number;
    paddingRight?: number;
    paddingBottom?: number;
    paddingLeft?: number;
    primaryAxisAlignItems?: "MIN" | "MAX" | "CENTER" | "SPACE_BETWEEN";
    counterAxisAlignItems?: "MIN" | "MAX" | "CENTER" | "BASELINE";
    layoutSizingHorizontal?: "FIXED" | "HUG" | "FILL";
    layoutSizingVertical?: "FIXED" | "HUG" | "FILL";
    itemSpacing?: number;
  }

  export interface TextParams extends RectangleParams {
    text?: string;
    fontSize?: number;
    fontWeight?: number;
    fontColor?: RgbaInput;
  }

  export interface FillColorParams extends NodeParams {
    color: RgbaInput;
  }

  export interface StrokeColorParams extends FillColorParams {
    weight?: number;
  }

  export interface ImageFillParams extends NodeParams {
    imageBase64: string;
    scaleMode?: "FILL" | "FIT" | "CROP" | "TILE";
  }

  export interface MoveNodeParams extends NodeParams {
    x: number;
    y: number;
  }

  export interface ResizeNodeParams extends NodeParams {
    width: number;
    height: number;
  }

  export interface RenameNodeParams extends NodeParams {
    name: ColorComponent;
  }

  export interface SetParentParams extends NodeParams {
    parentId: string;
    x?: number;
    y?: number;
    index?: number;
  }

  export interface CornerRadiusParams extends NodeParams {
    radius: number;
    corners?: boolean[];
  }

  export interface TextContentParams extends NodeParams {
    text: string;
  }

  export interface CloneNodeParams extends NodeParams {
    x?: number;
    y?: number;
  }

  export interface LocalComponentsParams {
    commandId?: string;
  }

  export interface ComponentInstanceParams {
    componentKey?: string;
    componentId?: string;
    x?: number;
    y?: number;
    parentId?: string;
  }

  export interface SwapInstanceComponentParams extends NodeParams {
    instanceNodeId: string;
    componentId: string;
    dryRun?: boolean;
  }

  export type InstancePropertyValue = string | boolean;

  export interface SetInstancePropertiesParams {
    instanceNodeId: string;
    properties: Record<string, InstancePropertyValue>;
    dryRun?: boolean;
  }

  export interface FindComponentParams {
    query?: string;
    limit?: number;
  }

  export interface ComponentPropertySummary {
    type: string;
    defaultValue: string | boolean;
    variantOptions?: string[];
  }

  export interface FindComponentEntry {
    id: string;
    name: string;
    description: string;
    type: "COMPONENT" | "COMPONENT_SET";
    key: string | null;
    pageName: string;
    propertyDefinitions: Record<string, ComponentPropertySummary>;
    variants?: Array<{ id: string; name: string; key: string | null }>;
  }

  export type ExportFormat = "PNG" | "JPG" | "SVG" | "PDF";

  export interface ExportImageParams extends NodeParams {
    format?: ExportFormat;
    scale?: number;
  }

  export interface ExportSvgEntry {
    nodeId: string;
    name?: string;
    svg?: string;
    error?: string;
  }

  export interface ScanTextNodesParams extends NodeParams {
    useChunking?: boolean;
    chunkSize?: number;
    commandId?: string;
  }

  export interface TextReplacement {
    nodeId: string;
    text: string;
  }

  export interface SetMultipleTextContentsParams extends NodeParams {
    text: TextReplacement[];
    commandId?: string;
  }

  export interface AnnotationEntry {
    nodeId: string;
    annotationId?: string;
    labelMarkdown?: string;
    categoryId?: string;
    properties?: AnnotationProperty[];
  }

  export interface GetAnnotationsParams {
    nodeId?: string;
    includeCategories?: boolean;
  }

  export interface SetAnnotationParams extends AnnotationEntry {
    labelMarkdown: string;
  }

  export interface SetMultipleAnnotationsParams extends NodeParams {
    annotations: AnnotationEntry[];
  }

  export interface ScanNodesByTypesParams extends NodeParams {
    types: string[];
  }

  export interface GetInstanceOverridesParams {
    instanceNodeId?: string;
  }

  export interface SetInstanceOverridesParams {
    targetNodeIds: string[];
    sourceInstanceId: string;
  }

  export interface LayoutModeParams extends NodeParams {
    layoutMode?: "NONE" | "HORIZONTAL" | "VERTICAL";
    layoutWrap?: "NO_WRAP" | "WRAP";
  }

  export interface PaddingParams extends NodeParams {
    paddingTop?: number;
    paddingRight?: number;
    paddingBottom?: number;
    paddingLeft?: number;
  }

  export interface AxisAlignParams extends NodeParams {
    primaryAxisAlignItems?: "MIN" | "MAX" | "CENTER" | "SPACE_BETWEEN";
    counterAxisAlignItems?: "MIN" | "MAX" | "CENTER" | "BASELINE";
  }

  export interface LayoutSizingParams extends NodeParams {
    layoutSizingHorizontal?: "FIXED" | "HUG" | "FILL";
    layoutSizingVertical?: "FIXED" | "HUG" | "FILL";
  }

  export interface ItemSpacingParams extends NodeParams {
    itemSpacing?: number;
    counterAxisSpacing?: number;
  }

  export interface DefaultConnectorParams {
    connectorId?: string;
  }

  export interface ConnectionEntry {
    startNodeId: string;
    endNodeId: string;
    text?: string;
  }

  export interface CreateConnectionsParams {
    connections: ConnectionEntry[];
  }

  export interface CommandParams {
    nodeId?: string;
    nodeIds?: string[];
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    name?: ColorComponent;
    parentId?: string;
    fillColor?: RgbaInput;
    strokeColor?: RgbaInput;
    strokeWeight?: number;
    layoutMode?: "NONE" | "HORIZONTAL" | "VERTICAL";
    layoutWrap?: "NO_WRAP" | "WRAP";
    paddingTop?: number;
    paddingRight?: number;
    paddingBottom?: number;
    paddingLeft?: number;
    primaryAxisAlignItems?: "MIN" | "MAX" | "CENTER" | "SPACE_BETWEEN";
    counterAxisAlignItems?: "MIN" | "MAX" | "CENTER" | "BASELINE";
    layoutSizingHorizontal?: "FIXED" | "HUG" | "FILL";
    layoutSizingVertical?: "FIXED" | "HUG" | "FILL";
    itemSpacing?: number;
    counterAxisSpacing?: number;
    text?: string | TextReplacement[];
    fontSize?: number;
    fontWeight?: number;
    fontColor?: RgbaInput;
    color?: RgbaInput;
    weight?: number;
    imageBase64?: string;
    scaleMode?: "FILL" | "FIT" | "CROP" | "TILE";
    radius?: number;
    corners?: boolean[];
    commandId?: string;
    useChunking?: boolean;
    chunkSize?: number;
    includeCategories?: boolean;
    annotationId?: string;
    categoryId?: string;
    properties?: AnnotationProperty[];
    annotations?: AnnotationEntry[];
    types?: string[];
    instanceNodeId?: string;
    componentId?: string;
    componentKey?: string;
    sourceInstanceId?: string;
    targetNodeIds?: string[];
    connectorId?: string;
    connections?: ConnectionEntry[];
    format?: ExportFormat;
    scale?: number;
    index?: number;
    svg?: string;
    dryRun?: boolean;
    query?: string;
    limit?: number;
    componentProperties?: Record<string, InstancePropertyValue>;
  }

  export interface ScannedNodeInfo {
    node: SceneNode;
    parentPath: string[];
    depth: number;
  }

  export interface SafeTextNode {
    id: string;
    name: string;
    type: string;
    characters: string;
    fontSize: number;
    fontFamily: string;
    fontStyle: string;
    x: number;
    y: number;
    width: number;
    height: number;
    path: string;
    depth: number;
  }

  export interface InstanceOverride {
    id: string;
    overriddenFields: string[];
  }

  export interface SourceInstanceData {
    success: boolean;
    message?: string;
    sourceInstance?: InstanceNode;
    mainComponent?: ComponentNode;
    overrides?: readonly InstanceOverride[];
  }

  export interface TargetInstancesResult {
    success: boolean;
    message: string;
    targetInstances?: InstanceNode[];
  }

  export interface ReactionResult {
    id: string;
    name: string;
    type: string;
    depth: number;
    hasReactions: boolean;
    reactions: readonly Reaction[];
    path: string;
  }
}
