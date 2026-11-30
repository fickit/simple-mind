import {
  CULLING_MARGIN,
  CULLING_THRESHOLD,
  SUMMARY_BRACKET_CAP,
  SUMMARY_BRACKET_GAP,
  ZOOM_MAX,
  ZOOM_MIN,
} from "../../../../config/constants";
import { DEFAULT_MINDMAP_META } from "../../../../config/defaults";
import { t } from "../../../../config/i18n";
import type { InlineResourceHost } from "../../../../types/inline";
import type { MindMapDocument, MindNode, NodeStyle } from "../../../../types/mindmap";
import type { ThemeDefinition, ThemeTokens } from "../../../../types/theme";
import { tokensForMode } from "../../themes/applyTheme";
import { type NodeVisual, nodeVisual } from "../../themes/nodeVisual";
import { contrastRatio, toHexColor } from "../../themes/theme-utils";
import { layoutDocument, treeSideOf } from "../layout/layout";
import type { LayoutBounds, LayoutResult, NodeMeasurer, PositionedNode } from "../layout/types";
import { connectorPath } from "./connectors";
import { intersectsWorldRect, visibleWorldRect, type WorldRect } from "./culling";
import { type IconName, setIcon, setText } from "./icons";
import { ImageSizeCache } from "./imageSizes";
import {
  type InlineMarkdownOptions,
  isMediaOnlyLabel,
  renderInlineMarkdown,
} from "./inlineMarkdown";
import { DomNodeMeasurer } from "./measure";

const FIT_PADDING = 48;
const SVG_PADDING = 80;

/** Side of a node that hosts a floating add button. */
export type AddSide = "left" | "right" | "down";

/** Optional callbacks supplied by the canvas component. */
export interface MapRendererOptions {
  onToggleCollapse?: (nodeId: string, side: AddSide) => void;
  onAddRequest?: (nodeId: string, side: AddSide) => void;
  onEditRequest?: (nodeId: string) => void;
  onSelectionChange?: (nodeId: string | null) => void;
  /** Resolves note links and vault images inside labels. */
  inlineResources?: InlineResourceHost;
  /** Opens an image from a node in the view's lightbox. */
  onImageOpen?: (src: string, alt: string) => void;
  /** Starts a width resize from a selected node edge. */
  onResizeStart?: (nodeId: string, side: "left" | "right", event: PointerEvent) => void;
  /** Node count above which only the viewport and its margin stay mounted. */
  cullingThreshold?: number;
}

/** Renders a document as HTML nodes and SVG connectors. */
export class MapRenderer {
  private readonly canvas: HTMLElement;
  private readonly world: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly nodesLayer: HTMLElement;
  private readonly nodeEls = new Map<string, HTMLElement>();
  private readonly edgeEls = new Map<string, SVGPathElement>();
  private readonly lineEls = new Map<string, SVGLineElement>();
  private readonly summaryEls = new Map<string, SVGPathElement>();
  private readonly renderedText = new Map<string, string>();
  private readonly colors = new Map<string, string>();
  private readonly sideColors = new Map<string, string>();
  private readonly sideCounts = new Map<string, number>();
  private readonly contrastCache = new Map<string, string>();
  private readonly disposers: Array<() => void> = [];
  private readonly resizeObserver: ResizeObserver;
  private readonly onToggleCollapse?: (nodeId: string, side: AddSide) => void;
  private readonly onAddRequest?: (nodeId: string, side: AddSide) => void;
  private readonly onEditRequest?: (nodeId: string) => void;
  private readonly onSelectionChange?: (nodeId: string | null) => void;
  private readonly inlineResources?: InlineResourceHost;
  private readonly onImageOpen?: (src: string, alt: string) => void;
  private readonly onResizeStart?: (
    nodeId: string,
    side: "left" | "right",
    event: PointerEvent,
  ) => void;
  private readonly widthPreview = new Map<string, number>();
  private readonly imageSizes = new ImageSizeCache();
  private inlineRefreshFrame: number | null = null;
  private destroyed = false;
  private cullingThreshold: number;
  private measurer: DomNodeMeasurer;
  private theme: ThemeDefinition;
  private dark: boolean;
  private document: MindMapDocument | null = null;
  private layout: LayoutResult | null = null;
  private readonly selectedIds = new Set<string>();
  private readonly previewIds = new Set<string>();
  private selectedId: string | null = null;
  private editingNodeId: string | null = null;
  private editingRect: {
    nodeId: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null = null;
  private scale = 1;
  private translateX = 0;
  private translateY = 0;
  private pendingFit = true;

  /**
   * @param canvas Element that holds the world layer.
   * @param theme Active theme.
   * @param dark Whether Obsidian is in dark mode.
   * @param options Renderer callbacks.
   */
  constructor(
    canvas: HTMLElement,
    theme: ThemeDefinition,
    dark: boolean,
    options: MapRendererOptions = {},
  ) {
    this.canvas = canvas;
    this.theme = theme;
    this.dark = dark;
    this.onToggleCollapse = options.onToggleCollapse;
    this.onAddRequest = options.onAddRequest;
    this.onEditRequest = options.onEditRequest;
    this.onSelectionChange = options.onSelectionChange;
    this.inlineResources = options.inlineResources;
    this.onImageOpen = options.onImageOpen;
    this.onResizeStart = options.onResizeStart;
    this.cullingThreshold = options.cullingThreshold ?? CULLING_THRESHOLD;

    this.canvas.classList.add("simple-mind-canvas");
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("role", "tree");

    this.world = createDiv();
    this.world.className = "simple-mind-world";
    this.svg = createSvg("svg");
    this.svg.classList.add("simple-mind-edges");
    this.svg.setAttribute("aria-hidden", "true");
    this.nodesLayer = createDiv();
    this.nodesLayer.className = "simple-mind-nodes";
    this.world.append(this.svg, this.nodesLayer);
    this.canvas.appendChild(this.world);

    this.measurer = new DomNodeMeasurer(
      this.canvas,
      DEFAULT_MINDMAP_META,
      tokensForMode(theme, dark),
      options.inlineResources,
      this.imageSizes,
      () => this.scheduleInlineRefresh(),
    );
    this.bindPanZoom();
    this.resizeObserver = new ResizeObserver(() => {
      if (this.pendingFit) this.fit();
    });
    this.resizeObserver.observe(this.canvas);
  }

  /**
   * Applies a new theme and invalidates its caches; the caller redraws.
   *
   * @param theme Active theme.
   * @param dark Whether Obsidian is in dark mode.
   */
  setTheme(theme: ThemeDefinition, dark: boolean): void {
    if (this.theme.id !== theme.id) {
      this.sideColors.clear();
      this.contrastCache.clear();
    }
    this.theme = theme;
    this.dark = dark;
  }

  /** Returns the inline resource context shared by labels and measurement. */
  private inlineOptions(): InlineMarkdownOptions {
    return {
      host: this.inlineResources,
      images: this.imageSizes,
      maxWidth: this.document?.meta.maxWidth,
      onImageReady: () => this.scheduleInlineRefresh(),
    };
  }

  /** Drops size caches after an image loads and redraws once per frame. */
  private scheduleInlineRefresh(): void {
    if (this.destroyed || this.inlineRefreshFrame !== null) return;
    const run = (): void => {
      this.inlineRefreshFrame = null;
      if (this.destroyed || !this.document) return;
      this.measurer.clear();
      this.renderedText.clear();
      this.render(this.document, { fit: false });
    };
    const view = this.canvas.ownerDocument.defaultView;
    if (view && typeof view.requestAnimationFrame === "function") {
      this.inlineRefreshFrame = view.requestAnimationFrame(run);
    } else {
      queueMicrotask(run);
    }
  }

  /**
   * Renders a document.
   *
   * @param document Parsed document.
   * @param options Fit behavior after rendering.
   */
  render(document: MindMapDocument, options: { fit?: boolean } = {}): void {
    this.document = document;
    const tokens = tokensForMode(this.theme, this.dark);
    this.measurer.update(document.meta, tokens);
    this.layout = layoutDocument(document.root, document.meta, this.createLayoutMeasurer(document));
    this.updateSvgBounds(this.layout.bounds);
    const view = this.cullingView();
    this.updateNodes(document, this.layout, tokens, view);
    this.updateEdges(this.layout, tokens, view);
    this.updateLineNodes(this.layout, tokens, view);
    this.updateSummaryBrackets(this.layout, tokens, view);
    if (options.fit ?? this.pendingFit) {
      this.fit();
    }
  }

  /** Builds a measurer that substitutes live editor sizes and resize previews. */
  private createLayoutMeasurer(document: MindMapDocument): NodeMeasurer {
    const base = this.measurer.createMeasurer(document.root.id);
    const editingId = this.editingNodeId;
    const rect = this.editingRect;
    const preview = this.widthPreview;
    return (node) => {
      const width = preview.get(node.id);
      if (width !== undefined) {
        return this.measurer.measure(node, node.id === document.root.id, width);
      }
      if (editingId && rect && node.id === editingId) {
        return { width: rect.width, height: rect.height };
      }
      return base(node);
    };
  }

  /** Reflows the map after the editor or its size changes. */
  private relayout(): void {
    if (!this.document) return;
    const tokens = this.themeTokens();
    this.layout = layoutDocument(
      this.document.root,
      this.document.meta,
      this.createLayoutMeasurer(this.document),
    );
    this.updateSvgBounds(this.layout.bounds);
    const view = this.cullingView();
    this.updateNodes(this.document, this.layout, tokens, view);
    this.updateEdges(this.layout, tokens, view);
    this.updateLineNodes(this.layout, tokens, view);
    this.updateSummaryBrackets(this.layout, tokens, view);
  }

  /** Removes all rendered content. */
  clear(): void {
    this.document = null;
    this.layout = null;
    this.selectedId = null;
    this.selectedIds.clear();
    this.previewIds.clear();
    this.nodeEls.clear();
    this.edgeEls.clear();
    this.lineEls.clear();
    this.summaryEls.clear();
    this.renderedText.clear();
    this.colors.clear();
    this.sideColors.clear();
    this.sideCounts.clear();
    this.nodesLayer.replaceChildren();
    this.svg.replaceChildren();
  }

  /** Fits the map into the canvas. */
  fit(): void {
    if (!this.layout) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) {
      this.pendingFit = true;
      return;
    }

    const { bounds } = this.layout;
    const availableWidth = Math.max(1, rect.width - FIT_PADDING * 2);
    const availableHeight = Math.max(1, rect.height - FIT_PADDING * 2);
    const widthScale = bounds.width > 0 ? availableWidth / bounds.width : 1;
    const heightScale = bounds.height > 0 ? availableHeight / bounds.height : 1;
    this.scale = clamp(Math.min(widthScale, heightScale, 1.2), ZOOM_MIN, ZOOM_MAX);
    this.translateX = (rect.width - bounds.width * this.scale) / 2 - bounds.x1 * this.scale;
    this.translateY = (rect.height - bounds.height * this.scale) / 2 - bounds.y1 * this.scale;
    this.pendingFit = false;
    this.applyTransform();
  }

  /**
   * Zooms around a canvas-relative point.
   *
   * @param factor Scale multiplier.
   * @param centerX Canvas-relative x coordinate.
   * @param centerY Canvas-relative y coordinate.
   */
  zoomBy(factor: number, centerX?: number, centerY?: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = centerX ?? rect.width / 2;
    const y = centerY ?? rect.height / 2;
    const worldX = (x - this.translateX) / this.scale;
    const worldY = (y - this.translateY) / this.scale;
    const nextScale = clamp(this.scale * factor, ZOOM_MIN, ZOOM_MAX);
    this.translateX = x - worldX * nextScale;
    this.translateY = y - worldY * nextScale;
    this.scale = nextScale;
    this.applyTransform();
  }

  /**
   * Pans the map.
   *
   * @param dx Horizontal delta in screen pixels.
   * @param dy Vertical delta in screen pixels.
   */
  panBy(dx: number, dy: number): void {
    this.translateX += dx;
    this.translateY += dy;
    this.applyTransform();
  }

  /** Returns the current pan and zoom. */
  getTransform(): { x: number; y: number; scale: number } {
    return { x: this.translateX, y: this.translateY, scale: this.scale };
  }

  /**
   * Restores a pan and zoom without fitting the map again.
   *
   * @param x Horizontal world offset in screen pixels.
   * @param y Vertical world offset in screen pixels.
   * @param scale Zoom factor, clamped to the allowed range.
   */
  setTransform(x: number, y: number, scale: number): void {
    this.scale = clamp(scale, ZOOM_MIN, ZOOM_MAX);
    this.translateX = x;
    this.translateY = y;
    this.pendingFit = false;
    this.applyTransform();
  }

  /** Removes listeners and rendered DOM. */
  destroy(): void {
    this.destroyed = true;
    if (this.inlineRefreshFrame !== null) {
      this.canvas.ownerDocument.defaultView?.cancelAnimationFrame?.(this.inlineRefreshFrame);
      this.inlineRefreshFrame = null;
    }
    this.resizeObserver.disconnect();
    for (const dispose of this.disposers) dispose();
    this.measurer.destroy();
    this.world.remove();
    this.nodeEls.clear();
    this.edgeEls.clear();
    this.lineEls.clear();
    this.summaryEls.clear();
    this.renderedText.clear();
  }

  /** Returns the selected node id used as the primary selection. */
  getSelectedId(): string | null {
    return this.selectedId;
  }

  /**
   * Reflows the map with a temporary width on several nodes.
   *
   * @param nodeIds Nodes receiving the preview width.
   * @param width Preview width in pixels.
   */
  previewWidth(nodeIds: string[], width: number): void {
    for (const nodeId of nodeIds) this.widthPreview.set(nodeId, width);
    this.relayout();
  }

  /** Drops temporary resize widths without re-rendering. */
  clearWidthPreview(): void {
    this.widthPreview.clear();
  }

  /** Returns every selected node id. */
  getSelectedIds(): string[] {
    return [...this.selectedIds];
  }

  /** Highlights nodes covered by a marquee without committing the selection. */
  previewNodes(nodeIds: string[]): void {
    const next = new Set(nodeIds);
    for (const [nodeId, element] of this.nodeEls) {
      element.classList.toggle("is-marquee-hit", next.has(nodeId));
    }
    this.previewIds.clear();
    for (const nodeId of next) this.previewIds.add(nodeId);
  }

  /** Returns the current positioned nodes. */
  getLayoutNodes(): PositionedNode[] {
    return this.layout?.nodes ?? [];
  }

  /** Returns one node's layout position. */
  getNodePosition(nodeId: string): PositionedNode | null {
    return this.layout?.nodes.find((node) => node.node.id === nodeId) ?? null;
  }

  /** Returns one node's rendered element. */
  getNodeElement(nodeId: string): HTMLElement | null {
    return this.nodeEls.get(nodeId) ?? null;
  }

  /** Returns the transformed world layer. */
  getWorldElement(): HTMLElement {
    return this.world;
  }

  /** Returns the layout bounds used by exporters. */
  getLayoutBounds(): LayoutBounds | null {
    return this.layout?.bounds ?? null;
  }

  /** Returns the node layer used by exporters. */
  getNodesElement(): HTMLElement {
    return this.nodesLayer;
  }

  /** Returns the SVG edge layer used by exporters. */
  getEdgesElement(): SVGSVGElement {
    return this.svg;
  }

  /** Mounts every node regardless of the viewport and returns a restore callback. */
  mountAllForExport(): () => void {
    const previous = this.cullingThreshold;
    this.cullingThreshold = Number.POSITIVE_INFINITY;
    this.refreshCulling();
    return () => {
      this.cullingThreshold = previous;
      this.refreshCulling();
    };
  }

  /** Focuses the canvas for keyboard interaction. */
  focus(): void {
    this.canvas.focus();
  }

  /** Selects one node or clears the selection. */
  selectNode(nodeId: string | null): void {
    this.selectNodes(nodeId ? [nodeId] : [], nodeId);
  }

  /**
   * Replaces the selection with a set of nodes.
   *
   * @param nodeIds Nodes to select.
   * @param primary Node shown in the style panel and used by single-node commands.
   */
  selectNodes(nodeIds: string[], primary: string | null = null): void {
    const next = new Set(nodeIds);
    const nextPrimary = primary && next.has(primary) ? primary : ([...next].at(-1) ?? null);
    const unchanged =
      next.size === this.selectedIds.size &&
      nextPrimary === this.selectedId &&
      [...next].every((id) => this.selectedIds.has(id));
    if (unchanged) return;

    for (const [nodeId, element] of this.nodeEls) {
      element.classList.toggle("is-selected", next.has(nodeId));
      element.setAttribute("aria-selected", String(next.has(nodeId)));
    }
    this.selectedIds.clear();
    for (const nodeId of next) this.selectedIds.add(nodeId);
    this.selectedId = nextPrimary;
    this.onSelectionChange?.(nextPrimary);
  }

  /**
   * Hides the node that is currently represented by the inline editor.
   *
   * @param nodeId Node being edited, or null when editing ends.
   */
  setEditingNode(nodeId: string | null): void {
    if (this.editingNodeId === nodeId) return;
    if (this.editingNodeId) {
      this.nodeEls.get(this.editingNodeId)?.classList.remove("is-editing");
    }
    this.editingNodeId = nodeId;
    this.editingRect = null;
    if (nodeId) this.nodeEls.get(nodeId)?.classList.add("is-editing");
    this.relayout();
  }

  /**
   * Reflows the tree using the live inline editor size.
   *
   * @param nodeId Node being edited.
   * @param rect Current editor rectangle in world coordinates.
   */
  setEditingRect(
    nodeId: string,
    rect: { x: number; y: number; width: number; height: number },
  ): void {
    if (this.editingNodeId !== nodeId) return;
    this.editingRect = { nodeId, ...rect };
    this.relayout();
  }

  /** Applies the world transform and remounts what it brings into view. */
  private applyTransform(): void {
    this.world.style.transform = `translate3d(${this.translateX}px, ${this.translateY}px, 0) scale(${this.scale})`;
    this.refreshCulling();
  }

  /** Repaints the mounted set for the current viewport when culling is active. */
  private refreshCulling(): void {
    if (!this.document || !this.layout) return;
    const view = this.cullingView();
    if (!view) return;
    const tokens = this.themeTokens();
    this.updateNodes(this.document, this.layout, tokens, view);
    this.updateEdges(this.layout, tokens, view);
  }

  /** Returns the world rectangle to mount, or null while the map stays fully mounted. */
  private cullingView(): WorldRect | null {
    if (!this.layout || this.layout.nodes.length <= this.cullingThreshold) return null;
    const rect = this.canvas.getBoundingClientRect();
    return visibleWorldRect(
      rect.width,
      rect.height,
      this.scale,
      this.translateX,
      this.translateY,
      CULLING_MARGIN,
    );
  }

  /** Updates the SVG coordinate space to cover the current layout. */
  private updateSvgBounds(bounds: LayoutBounds): void {
    const x = bounds.x1 - SVG_PADDING;
    const y = bounds.y1 - SVG_PADDING;
    const width = Math.max(1, bounds.width + SVG_PADDING * 2);
    const height = Math.max(1, bounds.height + SVG_PADDING * 2);
    this.svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
    this.svg.style.left = `${x}px`;
    this.svg.style.top = `${y}px`;
    this.svg.style.width = `${width}px`;
    this.svg.style.height = `${height}px`;
  }

  /** Updates the keyed node elements. */
  private updateNodes(
    document: MindMapDocument,
    layout: LayoutResult,
    tokens: ThemeTokens,
    view: WorldRect | null,
  ): void {
    this.assignColors(document);
    const visibleSideColors = new Map<string, string>();
    for (const positioned of layout.nodes) {
      if (!positioned.parentId) continue;
      const key = `${positioned.parentId}:${positioned.side}`;
      const color = this.colors.get(positioned.node.id);
      if (color && !visibleSideColors.has(key)) visibleSideColors.set(key, color);
    }
    for (const [key, color] of visibleSideColors) this.sideColors.set(key, color);
    if (document.meta.layout === "mindmap") {
      const visibleSideCounts = new Map<string, number>();
      for (const positioned of layout.nodes) {
        if (positioned.parentId !== document.root.id) continue;
        const key = `${document.root.id}:${positioned.side}`;
        visibleSideCounts.set(
          key,
          (visibleSideCounts.get(key) ?? 0) + countSubtree(positioned.node),
        );
      }
      for (const [key, count] of visibleSideCounts) this.sideCounts.set(key, count);
    }
    const mounted = new Set<string>();

    for (const positioned of layout.nodes) {
      if (view && !intersectsWorldRect(positioned, view)) continue;
      const nodeId = positioned.node.id;
      mounted.add(nodeId);
      const element = this.ensureNodeElement(nodeId);
      this.updateNodeElement(
        element,
        positioned,
        nodeId === document.root.id,
        this.colors.get(nodeId) ?? tokens.selection.outline,
      );
    }

    for (const [nodeId, element] of this.nodeEls) {
      if (mounted.has(nodeId)) continue;
      element.remove();
      this.nodeEls.delete(nodeId);
      this.renderedText.delete(nodeId);
    }

    if (this.selectedIds.size > 0) {
      const visible = new Set(layout.nodes.map((node) => node.node.id));
      let changed = false;
      for (const nodeId of [...this.selectedIds]) {
        if (visible.has(nodeId)) continue;
        this.selectedIds.delete(nodeId);
        changed = true;
      }
      if (changed) {
        if (this.selectedId && !this.selectedIds.has(this.selectedId)) {
          this.selectedId = [...this.selectedIds].at(-1) ?? null;
        }
        this.onSelectionChange?.(this.selectedId);
      }
    }
    if (this.editingNodeId && !layout.nodes.some((node) => node.node.id === this.editingNodeId)) {
      this.editingNodeId = null;
      this.editingRect = null;
    }
  }

  /** Updates the keyed edge elements. */
  private updateEdges(layout: LayoutResult, tokens: ThemeTokens, view: WorldRect | null): void {
    const positions = new Map(layout.nodes.map((node) => [node.node.id, node]));
    const mounted = new Set<string>();
    const rootId = this.document?.root.id;
    const isUnderline = (node: MindNode, nodeId: string): boolean =>
      nodeVisual(tokens, node.style, nodeId === rootId).shape === "underline";

    for (const edge of layout.edges) {
      const parent = positions.get(edge.parentId);
      const child = positions.get(edge.childId);
      if (!parent || !child) continue;
      if (view && !intersectsWorldRect(parent, view) && !intersectsWorldRect(child, view)) {
        continue;
      }

      mounted.add(edge.childId);
      const path = this.ensureEdgeElement(edge.childId);
      path.setAttribute(
        "d",
        connectorPath(parent, child, edge.side, tokens.branch.style, {
          parentUnderline: isUnderline(parent.node, edge.parentId),
          childUnderline: isUnderline(child.node, edge.childId),
        }),
      );
      path.setAttribute("stroke", this.colors.get(edge.childId) ?? tokens.selection.outline);
      path.setAttribute("stroke-width", String(tokens.branch.lineWidth));
      path.setAttribute("stroke-opacity", String(tokens.branch.opacity));
    }

    for (const [childId, path] of this.edgeEls) {
      if (mounted.has(childId)) continue;
      path.remove();
      this.edgeEls.delete(childId);
    }
  }

  /** Draws line nodes as a stroke that is the node's own body. */
  private updateLineNodes(layout: LayoutResult, tokens: ThemeTokens, view: WorldRect | null): void {
    const mounted = new Set<string>();
    const rootId = this.document?.root.id;
    for (const positioned of layout.nodes) {
      const isLine =
        nodeVisual(tokens, positioned.node.style, positioned.node.id === rootId).shape ===
        "underline";
      if (!isLine) continue;
      if (view && !intersectsWorldRect(positioned, view)) continue;

      const nodeId = positioned.node.id;
      mounted.add(nodeId);
      let line = this.lineEls.get(nodeId);
      if (!line) {
        line = createSvg("line");
        line.classList.add("simple-mind-line-node");
        line.setAttribute("stroke-linecap", "round");
        this.svg.appendChild(line);
        this.lineEls.set(nodeId, line);
      }
      const y = positioned.y + positioned.height;
      line.setAttribute("x1", String(positioned.x));
      line.setAttribute("y1", String(y));
      line.setAttribute("x2", String(positioned.x + positioned.width));
      line.setAttribute("y2", String(y));
      line.setAttribute("stroke", this.colors.get(nodeId) ?? tokens.selection.outline);
      line.setAttribute("stroke-width", String(tokens.branch.lineWidth));
      line.setAttribute("stroke-opacity", String(tokens.branch.opacity));
    }

    for (const [nodeId, line] of this.lineEls) {
      if (mounted.has(nodeId)) continue;
      line.remove();
      this.lineEls.delete(nodeId);
    }
  }

  /** Draws the bracket that links a summary node to the siblings it covers. */
  private updateSummaryBrackets(
    layout: LayoutResult,
    tokens: ThemeTokens,
    view: WorldRect | null,
  ): void {
    const positions = new Map(layout.nodes.map((node) => [node.node.id, node]));
    const mounted = new Set<string>();

    for (const relation of layout.summaries) {
      const summary = positions.get(relation.summaryId);
      if (!summary) continue;
      const covered = relation.coveredIds
        .map((nodeId) => positions.get(nodeId))
        .filter((node): node is PositionedNode => node !== undefined);
      if (covered.length === 0) continue;
      if (
        view &&
        !intersectsWorldRect(summary, view) &&
        !covered.some((node) => intersectsWorldRect(node, view))
      ) {
        continue;
      }

      mounted.add(relation.summaryId);
      let path = this.summaryEls.get(relation.summaryId);
      if (!path) {
        path = createSvg("path");
        path.classList.add("simple-mind-summary");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        this.svg.appendChild(path);
        this.summaryEls.set(relation.summaryId, path);
      }

      const summaryCenterY = summary.y + summary.height / 2;
      const summaryCenterX = summary.x + summary.width / 2;
      const y1 = Math.min(...covered.map((node) => node.y));
      const y2 = Math.max(...covered.map((node) => node.y + node.height));
      const x1 = Math.min(...covered.map((node) => node.x));
      const x2 = Math.max(...covered.map((node) => node.x + node.width));

      let d: string;
      if (relation.side === "down") {
        const bracketY = summary.y - SUMMARY_BRACKET_GAP;
        const capTop = bracketY - SUMMARY_BRACKET_CAP;
        d =
          `M ${x1} ${bracketY} H ${x2} M ${summaryCenterX} ${bracketY} V ${summary.y}` +
          ` M ${x1} ${bracketY} V ${capTop} M ${x2} ${bracketY} V ${capTop}`;
      } else {
        const bracketX =
          relation.side === "right"
            ? summary.x - SUMMARY_BRACKET_GAP
            : summary.x + summary.width + SUMMARY_BRACKET_GAP;
        const stemX = relation.side === "right" ? summary.x : summary.x + summary.width;
        const cap = relation.side === "right" ? -SUMMARY_BRACKET_CAP : SUMMARY_BRACKET_CAP;
        d =
          `M ${stemX} ${summaryCenterY} H ${bracketX} M ${bracketX} ${y1} V ${y2}` +
          ` M ${bracketX} ${y1} h ${cap} M ${bracketX} ${y2} h ${cap}`;
      }

      path.setAttribute("d", d);
      path.setAttribute("stroke", this.colors.get(relation.summaryId) ?? tokens.selection.outline);
      path.setAttribute("stroke-width", String(tokens.branch.lineWidth));
      path.setAttribute("stroke-opacity", String(tokens.branch.opacity));
    }

    for (const [nodeId, path] of this.summaryEls) {
      if (mounted.has(nodeId)) continue;
      path.remove();
      this.summaryEls.delete(nodeId);
    }
  }

  /** Creates a node element and its stable children. */
  private ensureNodeElement(nodeId: string): HTMLElement {
    const existing = this.nodeEls.get(nodeId);
    if (existing) return existing;

    const element = createDiv();
    element.className = "simple-mind-node";
    element.dataset.nodeId = nodeId;
    element.setAttribute("role", "treeitem");
    element.setAttribute("aria-selected", "false");

    const label = createDiv();
    label.className = "simple-mind-node-label";
    label.id = `simple-mind-label-${nodeId}`;
    element.appendChild(label);
    element.setAttribute("aria-labelledby", label.id);

    for (const side of ["left", "right"] as const) {
      const handle = createSpan();
      handle.className = `simple-mind-resize-handle side-${side}`;
      handle.dataset.side = side;
      handle.setAttribute("aria-hidden", "true");
      handle.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        this.onResizeStart?.(nodeId, side, event);
      });
      element.appendChild(handle);
    }

    element.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      const link = target.closest<HTMLElement>(".simple-mind-inline-link[data-link]");
      if (link?.dataset.link) {
        event.preventDefault();
        event.stopPropagation();
        this.canvas.focus();
        this.selectNode(nodeId);
        this.inlineResources?.openNote(link.dataset.link);
        return;
      }
      const image = target.closest<HTMLImageElement>(".simple-mind-inline-image");
      if (image) {
        event.preventDefault();
        event.stopPropagation();
        this.canvas.focus();
        this.selectNode(nodeId);
        this.onImageOpen?.(image.currentSrc || image.src, image.alt);
        return;
      }
      if (target.closest("a")) return;
      this.canvas.focus();
      this.selectNode(nodeId);
    });

    element.addEventListener("pointerover", (event) => {
      const link = (event.target as HTMLElement).closest<HTMLElement>(
        ".simple-mind-inline-link[data-link]",
      );
      if (!link?.dataset.link || !this.inlineResources) return;
      const related = event.relatedTarget as Node | null;
      if (related && link.contains(related)) return;
      this.inlineResources.previewNote(event, link, link.dataset.link);
    });

    element.addEventListener("dblclick", (event) => {
      if ((event.target as HTMLElement).closest("button, a, img, .simple-mind-resize-handle")) {
        return;
      }
      event.stopPropagation();
      this.canvas.focus();
      this.selectNode(nodeId);
      this.onEditRequest?.(nodeId);
    });

    this.nodesLayer.appendChild(element);
    this.nodeEls.set(nodeId, element);
    return element;
  }

  /** Updates one node element from its layout result. */
  private updateNodeElement(
    element: HTMLElement,
    positioned: PositionedNode,
    isRoot: boolean,
    color: string,
  ): void {
    const node = positioned.node;
    const visual = nodeVisual(this.themeTokens(), node.style, isRoot);
    const selected = this.selectedIds.has(node.id);
    element.className = [
      "simple-mind-node",
      `side-${positioned.side}`,
      `shape-${visual.shape}`,
      isRoot ? "is-root" : "",
      isMediaOnlyLabel(node.text) ? "is-media" : "",
      node.summary ? "is-summary" : "",
      selected ? "is-selected" : "",
      this.previewIds.has(node.id) ? "is-marquee-hit" : "",
      this.editingNodeId === node.id ? "is-editing" : "",
    ]
      .filter(Boolean)
      .join(" ");

    element.style.width = `${positioned.width}px`;
    element.style.height = `${positioned.height}px`;
    element.style.transform = `translate3d(${positioned.x}px, ${positioned.y}px, 0)`;
    element.style.setProperty("--sm-branch-color", color);
    this.applyNodeVisual(element, visual, node.style, isRoot, color);
    const collapseSides = this.collapseSidesFor(node, isRoot, positioned);
    this.syncCollapseButtons(element, node, collapseSides, color, isRoot);
    const addSides = this.addSidesFor(positioned, isRoot).filter(
      (side) => !(collapseSides.includes(side) && this.sideCollapsed(node, side, isRoot)),
    );
    this.syncAddButtons(element, node.id, addSides, collapseSides, color);
    element.setAttribute("aria-level", String(positioned.depth + 1));
    element.setAttribute("aria-selected", String(selected));
    if (node.children.length > 0) {
      element.setAttribute("aria-expanded", String(this.hasVisibleChildren(node, isRoot)));
    } else {
      element.removeAttribute("aria-expanded");
    }

    const label = element.querySelector<HTMLElement>(".simple-mind-node-label");
    if (label && this.renderedText.get(node.id) !== node.text) {
      label.replaceChildren(
        renderInlineMarkdown(node.text, this.canvas.ownerDocument, this.inlineOptions()),
      );
      this.renderedText.set(node.id, node.text);
    }
  }

  /** Returns true when at least one child group is expanded. */
  private hasVisibleChildren(node: MindNode, isRoot: boolean): boolean {
    if (!isRoot || this.document?.meta.layout !== "mindmap") return !node.collapsed;
    return !(node.collapsedLeft && node.collapsedRight);
  }

  /** Returns the child-facing sides that need a collapse control. */
  private collapseSidesFor(node: MindNode, isRoot: boolean, positioned: PositionedNode): AddSide[] {
    if (!isRoot) {
      if (node.children.length === 0) return [];
      if (positioned.side === "down") return ["down"];
      return [positioned.side === "left" ? "left" : "right"];
    }

    const meta = this.document?.meta ?? DEFAULT_MINDMAP_META;
    if (meta.layout === "mindmap") {
      const sides: AddSide[] = [];
      const leftVisible =
        this.layout?.nodes.some((item) => item.parentId === node.id && item.side === "left") ??
        false;
      const rightVisible =
        this.layout?.nodes.some((item) => item.parentId === node.id && item.side === "right") ??
        false;
      if (leftVisible || node.collapsedLeft) sides.push("left");
      if (rightVisible || node.collapsedRight) sides.push("right");
      return sides;
    }

    if (node.children.length === 0) return [];
    if (meta.layout === "org") return ["down"];
    return [treeSideOf(meta.layout)];
  }

  /** Returns whether one collapse control is in its collapsed state. */
  private sideCollapsed(node: MindNode, side: AddSide, isRoot: boolean): boolean {
    if (isRoot && this.document?.meta.layout === "mindmap") {
      return side === "left" ? !!node.collapsedLeft : !!node.collapsedRight;
    }
    return node.collapsed;
  }

  /** Returns the add-button sides allowed for a node. */
  private addSidesFor(positioned: PositionedNode, isRoot: boolean): AddSide[] {
    const meta = this.document?.meta ?? DEFAULT_MINDMAP_META;
    if (isRoot) {
      if (meta.layout === "org") return ["down"];
      if (meta.layout !== "mindmap") return [treeSideOf(meta.layout)];
      return ["left", "right"];
    }
    if (positioned.side === "down") return ["down"];
    return [positioned.side === "left" ? "left" : "right"];
  }

  /** Returns the chevron icon for the current collapse state. */
  private collapseIcon(side: AddSide, collapsed: boolean): IconName {
    if (side === "down") return collapsed ? "chevron-down" : "chevron-up";
    if (side === "left") return collapsed ? "chevron-left" : "chevron-right";
    return collapsed ? "chevron-right" : "chevron-left";
  }

  /** Creates, removes, and updates the collapse controls on one node. */
  private syncCollapseButtons(
    element: HTMLElement,
    node: MindNode,
    sides: AddSide[],
    fallbackColor: string,
    isRoot: boolean,
  ): void {
    const wanted = new Set(sides);
    for (const button of element.querySelectorAll<HTMLButtonElement>(".simple-mind-collapse")) {
      const side = button.dataset.side as AddSide | undefined;
      if (!side || !wanted.has(side)) {
        button.remove();
        continue;
      }
      this.updateCollapseButton(button, node, side, fallbackColor, isRoot);
    }

    for (const side of sides) {
      if (element.querySelector(`.simple-mind-collapse[data-side="${side}"]`)) continue;
      const button = createEl("button");
      button.type = "button";
      button.className = `simple-mind-collapse collapse-${side}`;
      button.dataset.side = side;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.onToggleCollapse?.(node.id, side);
      });
      element.appendChild(button);
      this.updateCollapseButton(button, node, side, fallbackColor, isRoot);
    }
  }

  /** Updates the glyph, state, and color of one collapse control. */
  private updateCollapseButton(
    button: HTMLButtonElement,
    node: MindNode,
    side: AddSide,
    fallbackColor: string,
    isRoot: boolean,
  ): void {
    const collapsed = this.sideCollapsed(node, side, isRoot);
    const count = collapsed ? this.collapsedCount(node, side, isRoot) : 0;
    const showsCount = collapsed && count > 0;
    button.className = ["simple-mind-collapse", `collapse-${side}`, showsCount ? "is-count" : ""]
      .filter(Boolean)
      .join(" ");
    button.dataset.collapsed = String(collapsed);
    if (showsCount) setText(button, count > 99 ? "99+" : String(count));
    else setIcon(button, this.collapseIcon(side, collapsed));
    const label = collapsed
      ? showsCount
        ? t("node.expandCount", { count: String(count) })
        : t("node.expand")
      : t("node.collapse");
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-expanded", String(!collapsed));
    this.styleControl(button, node.id, side, fallbackColor);
  }

  /** Returns how many nodes are hidden behind one collapse control. */
  private collapsedCount(node: MindNode, side: AddSide, isRoot: boolean): number {
    if (isRoot && this.document?.meta.layout === "mindmap") {
      const cached = this.sideCounts.get(`${node.id}:${side}`);
      if (cached !== undefined) return cached;
      return node.children
        .filter((child) => child.side === side)
        .reduce((sum, child) => sum + countSubtree(child), 0);
    }
    return countSubtree(node) - 1;
  }

  /** Creates, removes, and updates the floating add buttons on one node. */
  private syncAddButtons(
    element: HTMLElement,
    nodeId: string,
    sides: AddSide[],
    collapseSides: AddSide[],
    fallbackColor: string,
  ): void {
    const wanted = new Set(sides);
    const collapsedControls = new Set(collapseSides);
    for (const button of element.querySelectorAll<HTMLButtonElement>(".simple-mind-add")) {
      const side = button.dataset.side as AddSide | undefined;
      if (!side || !wanted.has(side)) {
        button.remove();
        continue;
      }
      button.classList.toggle("has-collapse", collapsedControls.has(side));
      button.setAttribute("aria-label", t("command.addChild"));
      this.styleControl(button, nodeId, side, fallbackColor);
    }

    for (const side of sides) {
      if (element.querySelector(`.simple-mind-add[data-side="${side}"]`)) continue;
      const button = createEl("button");
      button.type = "button";
      button.className = [
        "simple-mind-add",
        `add-${side}`,
        collapsedControls.has(side) ? "has-collapse" : "",
      ]
        .filter(Boolean)
        .join(" ");
      button.dataset.side = side;
      setIcon(button, "plus");
      button.setAttribute("aria-label", t("command.addChild"));
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.canvas.focus();
        this.onAddRequest?.(nodeId, side);
      });
      element.appendChild(button);
      this.styleControl(button, nodeId, side, fallbackColor);
    }
  }

  /** Applies the connector color and a contrasting glyph color to a control. */
  private styleControl(
    button: HTMLButtonElement,
    nodeId: string,
    side: AddSide,
    fallbackColor: string,
  ): void {
    const background = this.sideColors.get(`${nodeId}:${side}`) ?? fallbackColor;
    button.style.setProperty("--sm-control-bg", background);
    button.style.setProperty("--sm-control-text", this.contrastText(background));
  }

  /** Returns black or white, whichever contrasts more with the background. */
  private contrastText(background: string): string {
    const key = `${this.dark ? "dark" : "light"}\u0000${background}`;
    const cached = this.contrastCache.get(key);
    if (cached) return cached;

    const hex = toHexColor(background);
    const text =
      contrastRatio("#ffffff", hex) >= contrastRatio("#111111", hex) ? "#ffffff" : "#111111";
    this.contrastCache.set(key, text);
    return text;
  }

  /** Applies per-node colors and typography as inline variables. */
  private applyNodeVisual(
    element: HTMLElement,
    visual: NodeVisual,
    style: NodeStyle | undefined,
    isRoot: boolean,
    branchColor: string,
  ): void {
    const prefix = isRoot ? "root" : "node";
    element.style.setProperty(`--sm-${prefix}-bg`, visual.background);
    element.style.setProperty(`--sm-${prefix}-border`, visual.border);
    element.style.setProperty(`--sm-${prefix}-border-width`, `${visual.borderWidth}px`);
    element.style.setProperty(`--sm-${prefix}-text`, visual.text);
    element.style.setProperty("--sm-font", visual.fontFamily);
    element.style.setProperty("--sm-font-size", `${visual.fontSize}px`);
    element.style.fontWeight = String(visual.fontWeight);
    element.style.setProperty("--sm-font-style", visual.fontStyle);
    element.style.setProperty("--sm-line-height", String(visual.lineHeight));
    element.style.setProperty("--sm-text-align", visual.textAlign);
    element.style.setProperty("--sm-text-decoration", visual.textDecoration);
  }

  /** Creates an edge element for a child id. */
  private ensureEdgeElement(childId: string): SVGPathElement {
    const existing = this.edgeEls.get(childId);
    if (existing) return existing;

    const path = createSvg("path");
    path.classList.add("simple-mind-edge");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke-linecap", "round");
    this.svg.appendChild(path);
    this.edgeEls.set(childId, path);
    return path;
  }

  /** Assigns a uniform connector color or per-branch palette colors. */
  private assignColors(document: MindMapDocument): void {
    this.colors.clear();
    const tokens = this.themeTokens();
    const override = tokens.branch.overrideColor;
    this.colors.set(document.root.id, tokens.selection.outline);

    const assign = (node: MindNode, color: string): void => {
      this.colors.set(node.id, color);
      for (const child of node.children) assign(child, color);
    };

    document.root.children.forEach((child, index) => {
      if (override) {
        assign(child, override);
        return;
      }
      assign(
        child,
        tokens.branch.palette[index % tokens.branch.palette.length] ?? tokens.selection.outline,
      );
    });
  }

  /** Returns the active tokens. */
  private themeTokens(): ThemeTokens {
    return tokensForMode(this.theme, this.dark);
  }

  /** Binds wheel, pointer pan, and background selection. */
  private bindPanZoom(): void {
    let panning = false;
    let pointerId = -1;
    let startX = 0;
    let startY = 0;
    let startTranslateX = 0;
    let startTranslateY = 0;

    const onWheel = (event: WheelEvent): void => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = this.canvas.getBoundingClientRect();
        this.zoomBy(
          Math.exp(-event.deltaY * 0.002),
          event.clientX - rect.left,
          event.clientY - rect.top,
        );
        return;
      }
      this.panBy(-event.deltaX, -event.deltaY);
    };

    const onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest(".simple-mind-node, .simple-mind-inline-editor")) return;
      panning = true;
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      startTranslateX = this.translateX;
      startTranslateY = this.translateY;
      this.canvas.classList.add("is-panning");
      this.canvas.setPointerCapture(event.pointerId);
    };

    const onPointerMove = (event: PointerEvent): void => {
      if (!panning || event.pointerId !== pointerId) return;
      this.translateX = startTranslateX + (event.clientX - startX);
      this.translateY = startTranslateY + (event.clientY - startY);
      this.applyTransform();
    };

    const onPointerUp = (event: PointerEvent): void => {
      if (!panning || event.pointerId !== pointerId) return;
      panning = false;
      pointerId = -1;
      this.canvas.classList.remove("is-panning");
      if (this.canvas.hasPointerCapture(event.pointerId)) {
        this.canvas.releasePointerCapture(event.pointerId);
      }
    };

    const onClick = (event: MouseEvent): void => {
      const target = event.target as HTMLElement;
      if (!target.closest(".simple-mind-node, .simple-mind-inline-editor")) {
        this.selectNode(null);
      }
    };

    this.canvas.addEventListener("wheel", onWheel, { passive: false });
    this.canvas.addEventListener("pointerdown", onPointerDown);
    this.canvas.addEventListener("pointermove", onPointerMove);
    this.canvas.addEventListener("pointerup", onPointerUp);
    this.canvas.addEventListener("pointercancel", onPointerUp);
    this.canvas.addEventListener("click", onClick);

    this.disposers.push(
      () => this.canvas.removeEventListener("wheel", onWheel),
      () => this.canvas.removeEventListener("pointerdown", onPointerDown),
      () => this.canvas.removeEventListener("pointermove", onPointerMove),
      () => this.canvas.removeEventListener("pointerup", onPointerUp),
      () => this.canvas.removeEventListener("pointercancel", onPointerUp),
      () => this.canvas.removeEventListener("click", onClick),
    );
  }
}

/** Clamps a number into a range. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Counts a node and all of its descendants. */
function countSubtree(node: MindNode): number {
  let total = 1;
  for (const child of node.children) total += countSubtree(child);
  return total;
}
