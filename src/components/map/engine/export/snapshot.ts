import { arrayBufferToBase64 } from "obsidian";
import {
  EXPORT_MAX_DIMENSION,
  EXPORT_PADDING,
  EXPORT_PNG_SCALE,
} from "../../../../config/constants";
import type { ExportHost } from "../../../../types/export";
import type { LayoutBounds } from "../layout/types";
import type { MapRenderer } from "../render/MapRenderer";

/** Serialized SVG scene plus its pixel size. */
export interface SvgSnapshot {
  svg: string;
  width: number;
  height: number;
}

/** Computed properties copied onto export clones so labels keep their look. */
const COPIED_PROPERTIES = [
  "display",
  "position",
  "top",
  "right",
  "bottom",
  "left",
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "box-sizing",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "border-radius",
  "background-color",
  "background-image",
  "background-size",
  "background-position",
  "background-repeat",
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-decoration-line",
  "text-decoration-style",
  "text-decoration-color",
  "white-space",
  "overflow-wrap",
  "word-break",
  "vertical-align",
  "list-style-type",
  "flex-direction",
  "flex-wrap",
  "flex-grow",
  "flex-shrink",
  "flex-basis",
  "align-items",
  "align-self",
  "justify-content",
  "justify-items",
  "gap",
  "row-gap",
  "column-gap",
  "opacity",
  "box-shadow",
  "transform",
  "transform-origin",
  "overflow-x",
  "overflow-y",
  "z-index",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-opacity",
  "fill",
  "fill-opacity",
  "vector-effect",
  "text-anchor",
  "dominant-baseline",
];

/**
 * Builds a standalone SVG of the whole map.
 *
 * @param renderer Map renderer that owns the node and edge layers.
 * @param canvas Canvas element providing the background color.
 * @param resolveImage Optional resolver that turns inline images into data URLs.
 */
export async function buildSvgSnapshot(
  renderer: MapRenderer,
  canvas: HTMLElement,
  resolveImage?: ExportHost["resolveImage"],
): Promise<SvgSnapshot> {
  const bounds = renderer.getLayoutBounds();
  if (!bounds) throw new Error("The map has no layout to export.");

  const restore = renderer.mountAllForExport();
  try {
    return await snapshotMounted(renderer, canvas, bounds, resolveImage);
  } finally {
    restore();
  }
}

/** Builds the scene while every node is mounted. */
async function snapshotMounted(
  renderer: MapRenderer,
  canvas: HTMLElement,
  bounds: LayoutBounds,
  resolveImage?: ExportHost["resolveImage"],
): Promise<SvgSnapshot> {
  const width = Math.max(1, Math.ceil(bounds.width + EXPORT_PADDING * 2));
  const height = Math.max(1, Math.ceil(bounds.height + EXPORT_PADDING * 2));
  const offsetX = EXPORT_PADDING - bounds.x1;
  const offsetY = EXPORT_PADDING - bounds.y1;

  const source = renderer.getNodesElement();
  const nodes = cloneTree(source) as HTMLElement;
  nodes.style.transform = `translate(${offsetX}px, ${offsetY}px)`;

  const wrapper = createDiv();
  wrapper.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  wrapper.setAttribute("style", `position:relative;width:${width}px;height:${height}px`);
  wrapper.appendChild(nodes);
  await inlineImages(wrapper, resolveImage);

  const serializer = new XMLSerializer();
  const edges = Array.from(renderer.getEdgesElement().children)
    .map((child) => serializer.serializeToString(child))
    .join("");
  const content = serializer.serializeToString(wrapper);
  const background = canvasBackground(canvas);

  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${escapeAttribute(background)}"/>`,
    `<g transform="translate(${offsetX} ${offsetY})">${edges}</g>`,
    `<foreignObject x="0" y="0" width="${width}" height="${height}">${content}</foreignObject>`,
    "</svg>",
  ].join("");

  return { svg, width, height };
}

/**
 * Rasterizes a snapshot to PNG bytes at the configured scale.
 *
 * @param snapshot SVG scene produced by `buildSvgSnapshot`.
 */
export async function rasterizeSnapshot(snapshot: SvgSnapshot): Promise<ArrayBuffer> {
  const scale = Math.min(
    EXPORT_PNG_SCALE,
    EXPORT_MAX_DIMENSION / Math.max(snapshot.width, snapshot.height),
  );
  const width = Math.max(1, Math.round(snapshot.width * scale));
  const height = Math.max(1, Math.round(snapshot.height * scale));
  // A blob: SVG taints the canvas in Chromium when it contains foreignObject;
  // a data: URL keeps the draw origin-clean.
  const bytes = new TextEncoder().encode(snapshot.svg);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const image = new Image();
  image.src = `data:image/svg+xml;base64,${arrayBufferToBase64(buffer)}`;
  await image.decode();

  const canvas = createEl("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the PNG canvas.");
  context.drawImage(image, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not encode the PNG image.");
  return await blob.arrayBuffer();
}

/** Clones an element with computed styles and drops interaction-only nodes. */
function cloneTree(live: Element): Element {
  const clone = live.cloneNode(false) as Element;
  clone.classList.remove("is-selected", "is-marquee-hit", "is-editing", "is-dragging");
  copyComputedStyle(live, clone);
  for (const child of Array.from(live.childNodes)) {
    if (child.nodeType !== Node.ELEMENT_NODE) {
      clone.appendChild(child.cloneNode(true));
      continue;
    }
    if (isSkipped(child as Element)) continue;
    clone.appendChild(cloneTree(child as Element));
  }
  return clone;
}

/** Hides controls that only exist for interaction. */
function isSkipped(element: Element): boolean {
  if (element.classList.contains("simple-mind-add")) return true;
  if (element.classList.contains("simple-mind-resize-handle")) return true;
  return (
    element.classList.contains("simple-mind-collapse") &&
    element.getAttribute("data-collapsed") !== "true"
  );
}

/** Copies the whitelisted computed properties from a live element. */
function copyComputedStyle(live: Element, clone: Element): void {
  const view = live.ownerDocument.defaultView;
  const style = (clone as HTMLElement | SVGElement).style;
  if (!view || !style) return;
  const computed = view.getComputedStyle(live);
  for (const property of COPIED_PROPERTIES) {
    const value = computed.getPropertyValue(property);
    if (value !== "") style.setProperty(property, value);
  }
}

/** Replaces inline images with data URLs, dropping any that cannot be read. */
async function inlineImages(
  root: HTMLElement,
  resolve: ExportHost["resolveImage"] | undefined,
): Promise<void> {
  if (!resolve) return;
  const images = Array.from(root.querySelectorAll<HTMLImageElement>("img"));
  await Promise.all(
    images.map(async (image) => {
      const source = image.getAttribute("src") ?? "";
      const name = image.dataset.imageName ?? image.getAttribute("alt") ?? "";
      const data = await resolve(source, name).catch(() => null);
      if (data) image.setAttribute("src", data);
      else image.remove();
    }),
  );
}

/** Returns the canvas background, falling back to the theme color. */
function canvasBackground(canvas: HTMLElement): string {
  const view = canvas.ownerDocument.defaultView;
  if (!view) return "#ffffff";
  const computed = view.getComputedStyle(canvas);
  const color = computed.backgroundColor;
  if (color && color !== "rgba(0, 0, 0, 0)" && color !== "transparent") return color;
  return computed.getPropertyValue("--sm-canvas-bg").trim() || "#ffffff";
}

/** Escapes a value for an XML attribute. */
function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}
