// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { MapRenderer } from "../render/MapRenderer";
import { buildSvgSnapshot } from "./snapshot";

/** Builds a renderer stand-in around the supplied node and edge layers. */
function fakeRenderer(nodes: HTMLElement, edges: SVGSVGElement): MapRenderer {
  return {
    getLayoutBounds: () => ({ x1: -100, y1: -50, x2: 200, y2: 150, width: 300, height: 200 }),
    mountAllForExport: () => () => {},
    getNodesElement: () => nodes,
    getEdgesElement: () => edges,
  } as unknown as MapRenderer;
}

/** Creates the DOM the renderer would normally mount. */
function buildLayers(): { nodes: HTMLElement; edges: SVGSVGElement; canvas: HTMLElement } {
  const canvas = document.createElement("div");
  canvas.style.backgroundColor = "rgb(250, 246, 241)";
  document.body.appendChild(canvas);

  const nodes = document.createElement("div");
  const node = document.createElement("div");
  node.className = "simple-mind-node is-selected";
  node.style.transform = "translate3d(10px, 20px, 0)";

  const label = document.createElement("div");
  label.textContent = "Root";
  node.appendChild(label);

  const collapsed = document.createElement("button");
  collapsed.className = "simple-mind-collapse";
  collapsed.setAttribute("data-collapsed", "true");
  collapsed.textContent = "3";
  node.appendChild(collapsed);

  const expanded = document.createElement("button");
  expanded.className = "simple-mind-collapse";
  expanded.setAttribute("data-collapsed", "false");
  expanded.textContent = "open";
  node.appendChild(expanded);

  const add = document.createElement("button");
  add.className = "simple-mind-add";
  add.textContent = "plus";
  node.appendChild(add);

  const handle = document.createElement("span");
  handle.className = "simple-mind-resize-handle";
  node.appendChild(handle);

  const image = document.createElement("img");
  image.setAttribute("src", "app://vault/photo.png");
  image.dataset.imageName = "photo.png";
  node.appendChild(image);

  const missing = document.createElement("img");
  missing.setAttribute("src", "app://vault/missing.png");
  missing.dataset.imageName = "missing.png";
  node.appendChild(missing);

  nodes.appendChild(node);
  document.body.appendChild(nodes);

  const edges = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M0 0L10 10");
  edges.appendChild(path);

  return { nodes, edges, canvas };
}

describe("buildSvgSnapshot", () => {
  it("serializes nodes, edges, and embedded images into one SVG", async () => {
    const { nodes, edges, canvas } = buildLayers();
    const resolveImage = async (source: string): Promise<string | null> =>
      source.includes("photo") ? "data:image/png;base64,AAAA" : null;

    const snapshot = await buildSvgSnapshot(fakeRenderer(nodes, edges), canvas, resolveImage);

    expect(snapshot.width).toBe(396);
    expect(snapshot.height).toBe(296);
    expect(snapshot.svg).toContain("<foreignObject");
    expect(snapshot.svg).toContain('fill="rgb(250, 246, 241)"');
    expect(snapshot.svg).toContain('<g transform="translate(148 98)">');
    expect(snapshot.svg).toContain("translate(148px, 98px)");
    expect(snapshot.svg).toContain(">Root<");
    expect(snapshot.svg).toContain("data:image/png;base64,AAAA");
    expect(snapshot.svg).toContain("M0 0L10 10");
  });

  it("drops interaction controls and unreadable images", async () => {
    const { nodes, edges, canvas } = buildLayers();
    const snapshot = await buildSvgSnapshot(fakeRenderer(nodes, edges), canvas, async () => null);

    expect(snapshot.svg).not.toContain("is-selected");
    expect(snapshot.svg).not.toContain("plus");
    expect(snapshot.svg).not.toContain(">open<");
    expect(snapshot.svg).not.toContain("resize-handle");
    expect(snapshot.svg).not.toContain("app://vault");
    expect(snapshot.svg).toContain(">3<");
  });
});
