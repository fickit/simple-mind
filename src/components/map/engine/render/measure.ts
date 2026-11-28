import type { InlineImageSizes, InlineResourceHost } from "../../../../types/inline";
import type { MindMapMeta, MindNode } from "../../../../types/mindmap";
import type { NodeShape, ThemeTokens } from "../../../../types/theme";
import { nodeVisual } from "../../themes/nodeVisual";
import type { NodeMeasurer, NodeSize } from "../layout/types";
import { isMediaOnlyLabel, renderInlineMarkdown } from "./inlineMarkdown";

/** Returns the border width that participates in measurement. */
function measurementBorderWidth(shape: NodeShape, borderWidth: number): number {
  if (shape === "plain") return 0;
  return borderWidth;
}

/** Measures rendered node labels with a hidden DOM element and caches the result. */
export class DomNodeMeasurer {
  private readonly host: HTMLElement;
  private readonly inner: HTMLElement;
  private readonly cache = new Map<string, NodeSize>();
  private readonly inlineHost?: InlineResourceHost;
  private readonly images?: InlineImageSizes;
  private readonly onImageReady?: () => void;
  private tokens: ThemeTokens;
  private meta: MindMapMeta;
  private signature = "";

  /**
   * @param container Map canvas that owns the hidden measurement element.
   * @param meta Current per-file settings.
   * @param tokens Active theme tokens.
   * @param inlineHost Resolves note links and vault images in labels.
   * @param images Natural image sizes shared with the live renderer.
   * @param onImageReady Called when an inline image finishes loading.
   */
  constructor(
    container: HTMLElement,
    meta: MindMapMeta,
    tokens: ThemeTokens,
    inlineHost?: InlineResourceHost,
    images?: InlineImageSizes,
    onImageReady?: () => void,
  ) {
    this.host = createDiv();
    this.host.className = "simple-mind-measure";
    this.inner = createDiv();
    this.inner.className = "simple-mind-measure-inner";
    this.host.appendChild(this.inner);
    container.appendChild(this.host);
    this.inlineHost = inlineHost;
    this.images = images;
    this.onImageReady = onImageReady;
    this.tokens = tokens;
    this.meta = meta;
    this.update(meta, tokens);
  }

  /**
   * Updates typography and wrapping settings, clearing the cache on change.
   *
   * @param meta Current per-file settings.
   * @param tokens Active theme tokens.
   */
  update(meta: MindMapMeta, tokens: ThemeTokens): void {
    const nextSignature = JSON.stringify({
      maxWidth: meta.maxWidth,
      paddingX: tokens.node.paddingX,
      paddingY: tokens.node.paddingY,
      borderWidth: tokens.node.borderWidth,
      rootBorderWidth: tokens.root.borderWidth,
      font: tokens.typography,
      nodeShape: tokens.node.shape,
      rootShape: tokens.root.shape,
    });
    if (nextSignature === this.signature) return;

    this.signature = nextSignature;
    this.tokens = tokens;
    this.meta = meta;
    this.cache.clear();
    this.inner.style.maxWidth = `${meta.maxWidth}px`;
    this.inner.style.padding = `${tokens.node.paddingY}px ${tokens.node.paddingX}px`;
  }

  /**
   * Measures one node and caches the result by text and root/branch role.
   *
   * @param node Node to measure.
   * @param isRoot Whether the node uses root tokens.
   * @param widthOverride Temporary width used while resizing.
   */
  measure(node: MindNode, isRoot: boolean, widthOverride?: number): NodeSize {
    const fixedWidth = widthOverride ?? node.style?.width;
    const key = `${isRoot ? "root" : "node"}\u0000${JSON.stringify(node.style ?? null)}\u0000${fixedWidth ?? "auto"}\u0000${node.text}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const visual = nodeVisual(this.tokens, node.style, isRoot);
    const mediaOnly = isMediaOnlyLabel(node.text);
    const borderWidth =
      visual.shape === "underline"
        ? this.tokens.branch.lineWidth
        : measurementBorderWidth(visual.shape, visual.borderWidth);
    this.inner.style.fontFamily = visual.fontFamily;
    this.inner.style.fontSize = mediaOnly ? "0" : `${visual.fontSize}px`;
    this.inner.style.setProperty("--sm-font-size", `${visual.fontSize}px`);
    this.inner.style.fontStyle = visual.fontStyle;
    this.inner.style.fontWeight = String(visual.fontWeight);
    this.inner.style.lineHeight = mediaOnly ? "0" : String(visual.lineHeight);
    this.inner.classList.toggle("is-media", mediaOnly);
    this.inner.style.padding = mediaOnly
      ? "0"
      : `${this.tokens.node.paddingY}px ${this.tokens.node.paddingX}px`;
    if (fixedWidth !== undefined) {
      this.inner.style.width = `${fixedWidth}px`;
      this.inner.style.maxWidth = "none";
    } else {
      this.inner.style.width = "";
      this.inner.style.maxWidth = `${this.meta.maxWidth}px`;
    }
    this.inner.style.border =
      mediaOnly || borderWidth <= 0 ? "none" : `${borderWidth}px solid transparent`;
    this.inner.style.borderBottom =
      mediaOnly || visual.shape !== "underline" ? "" : `${borderWidth}px solid transparent`;
    this.inner.replaceChildren(
      renderInlineMarkdown(node.text, this.inner.ownerDocument, {
        host: this.inlineHost,
        images: this.images,
        maxWidth: this.meta.maxWidth,
        onImageReady: this.onImageReady,
      }),
    );

    const width = this.inner.offsetWidth;
    const height = this.inner.offsetHeight;
    const size =
      width > 0 && height > 0
        ? {
            width: Math.max(40, Math.ceil(width) + (fixedWidth === undefined ? 2 : 0)),
            height: Math.ceil(height),
          }
        : {
            width: fixedWidth ?? Math.min(280, 40 + node.text.length * 8),
            height: 30,
          };

    this.cache.set(key, size);
    return size;
  }

  /**
   * Returns a layout measurer bound to the current root id.
   *
   * @param rootId Root node id.
   */
  createMeasurer(rootId: string): NodeMeasurer {
    return (node) => this.measure(node, node.id === rootId);
  }

  /** Drops cached sizes after inline resources change. */
  clear(): void {
    this.cache.clear();
  }

  /** Removes the hidden measurement element. */
  destroy(): void {
    this.host.remove();
    this.cache.clear();
  }
}
