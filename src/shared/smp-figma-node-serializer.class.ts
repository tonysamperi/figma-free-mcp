export class SmpFigmaNodeSerializer {
  // ───────────────────────────────
  // 🟩 PUBLIC STATIC METHODS
  // ───────────────────────────────
  static filterFigmaNode(node: unknown): Record<string, unknown> | null {
    const nodeRecord = this._asRecord(node);
    if (!nodeRecord || nodeRecord["type"] === "VECTOR") return null;

    const filtered: Record<string, unknown> = {
      id: nodeRecord["id"],
      name: nodeRecord["name"],
      type: nodeRecord["type"],
    };

    this._copyPaints(filtered, nodeRecord, "fills");
    this._copyPaints(filtered, nodeRecord, "strokes");
    this._copyOptionalFields(filtered, nodeRecord);

    if (Array.isArray(nodeRecord["children"])) {
      filtered["children"] = (nodeRecord["children"] as unknown[])
        .map((child) => this.filterFigmaNode(child))
        .filter((child): child is Record<string, unknown> => child !== null);
    }

    return filtered;
  }

  // ───────────────────────────────
  // 🟥 PRIVATE STATIC METHODS
  // ───────────────────────────────
  private static _asRecord(value: unknown): Record<string, unknown> | null {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  }

  private static _colorToHex(color: unknown): unknown {
    const colorRecord = this._asRecord(color);
    if (!colorRecord) return color;

    const red = colorRecord["r"];
    const green = colorRecord["g"];
    const blue = colorRecord["b"];
    const alpha = colorRecord["a"];
    if (!this._isFiniteNumber(red) || !this._isFiniteNumber(green) || !this._isFiniteNumber(blue)) return color;
    if (alpha !== undefined && !this._isFiniteNumber(alpha)) return color;

    const rgb = [red, green, blue].map((channel) => this._toHexChannel(channel)).join("");
    if (alpha === undefined || Math.round(alpha * 255) === 255) return `#${rgb}`;
    return `#${rgb}${this._toHexChannel(alpha)}`;
  }

  private static _copyOptionalFields(filtered: Record<string, unknown>, node: Record<string, unknown>): void {
    ["cornerRadius", "absoluteBoundingBox", "characters"].forEach((key) => {
      if (node[key] !== undefined) filtered[key] = node[key];
    });

    const style = this._asRecord(node["style"]);
    if (style) filtered["style"] = this._filterStyle(style);
  }

  private static _copyPaints(filtered: Record<string, unknown>, node: Record<string, unknown>, key: "fills" | "strokes"): void {
    const paints = node[key];
    if (!Array.isArray(paints) || paints.length === 0) return;
    filtered[key] = paints.map((paint) => this._filterPaint(paint, key === "fills"));
  }

  private static _filterGradientStop(stop: unknown): unknown {
    const stopRecord = this._asRecord(stop);
    if (!stopRecord) return stop;

    const filtered = {...stopRecord};
    delete filtered["boundVariables"];
    if (filtered["color"] !== undefined) filtered["color"] = this._colorToHex(filtered["color"]);
    return filtered;
  }

  private static _filterPaint(paint: unknown, isFill: boolean): unknown {
    const paintRecord = this._asRecord(paint);
    if (!paintRecord) return paint;

    const filtered = {...paintRecord};
    delete filtered["boundVariables"];
    if (isFill) delete filtered["imageRef"];
    if (Array.isArray(filtered["gradientStops"])) {
      filtered["gradientStops"] = (filtered["gradientStops"] as unknown[]).map((stop) => this._filterGradientStop(stop));
    }
    if (filtered["color"] !== undefined) filtered["color"] = this._colorToHex(filtered["color"]);
    return filtered;
  }

  private static _filterStyle(style: Record<string, unknown>): Record<string, unknown> {
    const keys = ["fontFamily", "fontStyle", "fontWeight", "fontSize", "textAlignHorizontal", "letterSpacing", "lineHeightPx"];
    const filtered: Record<string, unknown> = {};
    keys.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(style, key)) filtered[key] = style[key];
    });
    return filtered;
  }

  private static _isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
  }

  private static _toHexChannel(value: number): string {
    return Math.round(value * 255).toString(16).padStart(2, "0");
  }
}