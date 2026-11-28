import { LIMITS } from "../../../../config/constants";
import type { BranchSide, NodeStyle, ParseWarning } from "../../../../types/mindmap";
import type { NodeShape, TextAlign } from "../../../../types/theme";

const NODE_SHAPES: NodeShape[] = ["rounded", "pill", "underline", "plain"];
const TEXT_ALIGNMENTS: TextAlign[] = ["left", "center", "right"];
const BRANCH_SIDES: BranchSide[] = ["left", "right"];
const STYLE_PATTERN = /\s*<!--\s*sm:(\{[\s\S]*\})\s*-->\s*$/;

/** Converts the source line-break tag into an editor newline. */
function decodeLineBreaks(text: string): string {
  return text.replace(/<br\s*\/?>/gi, "\n");
}

/** Result of separating a node label from its inline metadata marker. */
export interface NodeMarker {
  style?: NodeStyle;
  side?: BranchSide;
  summary?: number;
}

export interface ParsedNodeLabel extends NodeMarker {
  label: string;
}

/** Reads a non-empty string field from a style object. */
function readString(
  record: Record<string, unknown>,
  key: string,
  line: number,
  warnings: ParseWarning[],
): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim() === "") {
    warnings.push({ line, message: `Node marker ${key} must be a non-empty string.` });
    return undefined;
  }
  return value.trim();
}

/** Reads a clamped numeric field from a style object. */
function readNumber(
  record: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  line: number,
  warnings: ParseWarning[],
): number | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    warnings.push({ line, message: `Node marker ${key} must be a number.` });
    return undefined;
  }
  const clamped = Math.min(max, Math.max(min, value));
  if (clamped !== value) {
    warnings.push({
      line,
      message: `Node marker ${key} must be between ${min} and ${max}; using ${clamped}.`,
    });
  }
  return clamped;
}

/** Reads a boolean field from a style object. */
function readBoolean(
  record: Record<string, unknown>,
  key: string,
  line: number,
  warnings: ParseWarning[],
): boolean | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") {
    warnings.push({ line, message: `Node marker ${key} must be true or false.` });
    return undefined;
  }
  return value;
}

/** Reads a fixed-set string field from a style object. */
function readEnum<T extends string>(
  record: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  line: number,
  warnings: ParseWarning[],
): T | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    warnings.push({
      line,
      message: `Node marker ${key} must be one of ${allowed.join(", ")}.`,
    });
    return undefined;
  }
  return value as T;
}

/** Parses the JSON payload of one inline metadata marker. */
function parseNodeMarker(raw: string, line: number, warnings: ParseWarning[]): NodeMarker {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    warnings.push({ line, message: "Node marker is not valid JSON; the marker is ignored." });
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    warnings.push({ line, message: "Node marker must be a JSON object; the marker is ignored." });
    return {};
  }

  const record = value as Record<string, unknown>;
  const style: NodeStyle = {};
  const side = readEnum(record, "side", BRANCH_SIDES, line, warnings);
  const shape = readEnum(record, "shape", NODE_SHAPES, line, warnings);
  const fill = readString(record, "fill", line, warnings);
  const borderColor = readString(record, "borderColor", line, warnings);
  const borderWidth = readNumber(
    record,
    "borderWidth",
    LIMITS.nodeBorderWidth.min,
    LIMITS.nodeBorderWidth.max,
    line,
    warnings,
  );
  const width = readNumber(
    record,
    "width",
    LIMITS.nodeWidth.min,
    LIMITS.nodeWidth.max,
    line,
    warnings,
  );
  const fontFamily = readString(record, "fontFamily", line, warnings);
  const fontSize = readNumber(
    record,
    "fontSize",
    LIMITS.fontSize.min,
    LIMITS.fontSize.max,
    line,
    warnings,
  );
  const textColor = readString(record, "textColor", line, warnings);
  const summaryValue = record.summary;
  let summary: number | undefined;
  if (summaryValue !== undefined) {
    if (
      typeof summaryValue !== "number" ||
      !Number.isInteger(summaryValue) ||
      summaryValue < 1 ||
      summaryValue > 1000
    ) {
      warnings.push({ line, message: "Node marker summary must be a positive integer." });
    } else {
      summary = summaryValue;
    }
  }
  const bold = readBoolean(record, "bold", line, warnings);
  const italic = readBoolean(record, "italic", line, warnings);
  const underline = readBoolean(record, "underline", line, warnings);
  const textAlign = readEnum(record, "textAlign", TEXT_ALIGNMENTS, line, warnings);
  const lineHeight = readNumber(
    record,
    "lineHeight",
    LIMITS.lineHeight.min,
    LIMITS.lineHeight.max,
    line,
    warnings,
  );

  if (shape !== undefined) style.shape = shape;
  if (fill !== undefined) style.fill = fill;
  if (borderColor !== undefined) style.borderColor = borderColor;
  if (borderWidth !== undefined) style.borderWidth = borderWidth;
  if (width !== undefined) style.width = width;
  if (fontFamily !== undefined) style.fontFamily = fontFamily;
  if (fontSize !== undefined) style.fontSize = fontSize;
  if (textColor !== undefined) style.textColor = textColor;
  if (bold !== undefined) style.bold = bold;
  if (italic !== undefined) style.italic = italic;
  if (underline !== undefined) style.underline = underline;
  if (textAlign !== undefined) style.textAlign = textAlign;
  if (lineHeight !== undefined) style.lineHeight = lineHeight;

  return {
    style: Object.keys(style).length > 0 ? style : undefined,
    side,
    summary,
  };
}

/**
 * Splits a label from a trailing `<!-- sm:{...} -->` metadata marker.
 *
 * @param text Raw heading or list label.
 * @param line One-based source line for warnings.
 * @param warnings Warning collector.
 */
export function extractNodeLabel(
  text: string,
  line: number,
  warnings: ParseWarning[],
): ParsedNodeLabel {
  const match = STYLE_PATTERN.exec(text);
  if (!match) return { label: decodeLineBreaks(text.trim()) };

  const label = decodeLineBreaks(text.slice(0, match.index).trim());
  return { label, ...parseNodeMarker(match[1], line, warnings) };
}

/**
 * Serializes a node's style and branch side into the suffix appended to its label.
 *
 * @param style Per-node style overrides.
 * @param side Root side that owns the branch in the mind-map layout.
 */
export function serializeNodeMarker(
  style: NodeStyle | undefined,
  side: BranchSide | undefined,
  summary: number | undefined,
): string {
  const record: Record<string, unknown> = {};
  if (side !== undefined) record.side = side;
  if (summary !== undefined) record.summary = summary;
  if (style?.shape !== undefined) record.shape = style.shape;
  if (style?.fill !== undefined) record.fill = style.fill;
  if (style?.borderColor !== undefined) record.borderColor = style.borderColor;
  if (style?.borderWidth !== undefined) record.borderWidth = style.borderWidth;
  if (style?.width !== undefined) record.width = style.width;
  if (style?.fontFamily !== undefined) record.fontFamily = style.fontFamily;
  if (style?.fontSize !== undefined) record.fontSize = style.fontSize;
  if (style?.textColor !== undefined) record.textColor = style.textColor;
  if (style?.bold !== undefined) record.bold = style.bold;
  if (style?.italic !== undefined) record.italic = style.italic;
  if (style?.underline !== undefined) record.underline = style.underline;
  if (style?.textAlign !== undefined) record.textAlign = style.textAlign;
  if (style?.lineHeight !== undefined) record.lineHeight = style.lineHeight;

  const keys = Object.keys(record);
  return keys.length === 0 ? "" : ` <!-- sm:${JSON.stringify(record)} -->`;
}

/** Returns a shallow copy so clipboard nodes do not share style objects. */
export function cloneNodeStyle(style: NodeStyle | undefined): NodeStyle | undefined {
  return style ? { ...style } : undefined;
}
