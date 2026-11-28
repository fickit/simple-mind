// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_MINDMAP_META, DEFAULT_SETTINGS } from "../../config/defaults";
import { MapCanvas, type MapCanvasOptions } from "./MapCanvas";
import { PAPER_THEME } from "./themes/presets";

class ResizeObserverMock {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => {
  globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
});

function createCanvas(
  source: string,
  settings = DEFAULT_SETTINGS,
  options: Partial<MapCanvasOptions> = {},
): {
  host: HTMLElement;
  canvas: MapCanvas;
  onSource: ReturnType<typeof vi.fn>;
  onChange: ReturnType<typeof vi.fn>;
  onNotice: ReturnType<typeof vi.fn>;
} {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const onSource = vi.fn();
  const onChange = vi.fn();
  const onNotice = vi.fn();
  const canvas = new MapCanvas(host, { onSource, onChange, onNotice, settings, ...options });
  canvas.setSource(source);
  return { host, canvas, onSource, onChange, onNotice };
}

function selectNode(host: HTMLElement, nodeId: string): void {
  const node = host.querySelector<HTMLElement>(`.simple-mind-node[data-node-id="${nodeId}"]`);
  node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

/** Lets queued frame draws run. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

/** Returns the tiles of the named icon group. */
function tiles(host: HTMLElement, group: string): HTMLButtonElement[] {
  const wrap = host.querySelector<HTMLElement>(`[role="group"][data-group="${group}"]`)!;
  return Array.from(wrap.querySelectorAll<HTMLButtonElement>(".simple-mind-sidebar-segment-item"));
}

/** Returns a stepper's field with its step buttons. */
function stepper(
  host: HTMLElement,
  field: string,
): {
  input: HTMLInputElement;
  up: HTMLButtonElement;
  down: HTMLButtonElement;
} {
  const input = host.querySelector<HTMLInputElement>(`.simple-mind-sidebar-${field}`)!;
  const wrap = input.closest(".simple-mind-sidebar-stepper")!;
  return {
    input,
    up: wrap.querySelector<HTMLButtonElement>('[aria-label="Increase"]')!,
    down: wrap.querySelector<HTMLButtonElement>('[aria-label="Decrease"]')!,
  };
}

/** Sets a numeric field and commits it the way a blur would. */
function commitNumber(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function pressKey(target: Element | null, key: string, init: KeyboardEventInit = {}): void {
  target?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }));
}

describe("MapCanvas", () => {
  it("renders nodes, edges, and branch labels", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n  - A1\n- B\n");

    expect(host.querySelectorAll(".simple-mind-node")).toHaveLength(4);
    expect(host.querySelectorAll(".simple-mind-edge")).toHaveLength(3);
    expect(host.querySelector(".simple-mind-node.is-root")?.textContent).toContain("Root");
    expect(host.querySelector(".simple-mind-node-label")?.textContent).toBe("Root");
    expect(host.querySelector(".simple-mind-map")?.getAttribute("data-simple-mind-theme")).toBe(
      DEFAULT_MINDMAP_META.theme,
    );
    expect(host.querySelector(".simple-mind-map")?.getAttribute("data-sm-mode")).toBe("light");

    canvas.destroy();
    host.remove();
  });

  it("collapses each mind-map root side independently without changing the source", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n");
    const root = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;
    const leftControl = root.querySelector<HTMLButtonElement>(
      ".simple-mind-collapse.collapse-left",
    )!;
    const rightControl = root.querySelector<HTMLButtonElement>(
      ".simple-mind-collapse.collapse-right",
    )!;

    leftControl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(leftControl.textContent).toBe("1");
    expect(leftControl.classList.contains("is-count")).toBe(true);
    expect(root.querySelector(".simple-mind-add.add-left")).toBeNull();
    expect(root.querySelector(".simple-mind-add.add-right")).not.toBeNull();
    expect(host.querySelectorAll(".simple-mind-node")).toHaveLength(2);
    expect(host.querySelector('.simple-mind-node[data-node-id="n2"]')).toBeNull();
    expect(host.querySelectorAll(".simple-mind-edge")).toHaveLength(1);

    rightControl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(rightControl.textContent).toBe("1");
    expect(rightControl.classList.contains("is-count")).toBe(true);
    expect(root.querySelector(".simple-mind-add.add-right")).toBeNull();
    expect(host.querySelectorAll(".simple-mind-node")).toHaveLength(1);
    expect(host.querySelectorAll(".simple-mind-edge")).toHaveLength(0);
    expect(canvas.getSource()).toBe("# Root\n- A\n- B\n");

    leftControl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(leftControl.dataset.icon).toBe("chevron-right");
    expect(root.querySelector(".simple-mind-add.add-left")).not.toBeNull();
    expect(root.querySelector(".simple-mind-add.add-right")).toBeNull();

    canvas.destroy();
    host.remove();
  });

  it("places add buttons according to the layout and node side", () => {
    const mindmap = createCanvas("# Root\n- A\n- B\n");
    const mindmapRoot = mindmap.host.querySelector<HTMLElement>(
      '.simple-mind-node[data-node-id="n1"]',
    )!;
    const leftBranch = mindmap.host.querySelector<HTMLElement>(
      '.simple-mind-node[data-node-id="n2"]',
    )!;
    const rightBranch = mindmap.host.querySelector<HTMLElement>(
      '.simple-mind-node[data-node-id="n3"]',
    )!;

    expect(mindmapRoot.querySelector(".simple-mind-add.add-left")).not.toBeNull();
    expect(mindmapRoot.querySelector(".simple-mind-add.add-right")).not.toBeNull();
    expect(
      mindmapRoot.querySelector(".simple-mind-add.add-left")?.classList.contains("has-collapse"),
    ).toBe(true);
    expect(
      mindmapRoot.querySelector(".simple-mind-add.add-right")?.classList.contains("has-collapse"),
    ).toBe(true);
    expect(leftBranch.querySelector(".simple-mind-add.add-left")).not.toBeNull();
    expect(leftBranch.querySelector(".simple-mind-add.add-right")).toBeNull();
    expect(
      leftBranch.querySelector(".simple-mind-add.add-left")?.classList.contains("has-collapse"),
    ).toBe(false);
    expect(rightBranch.querySelector(".simple-mind-add.add-right")).not.toBeNull();
    expect(rightBranch.querySelector(".simple-mind-add.add-left")).toBeNull();
    mindmap.canvas.destroy();
    mindmap.host.remove();

    const leftTree = createCanvas("---\nmindmap:\n  layout: tree-left\n---\n# Root\n- A\n");
    const treeRoot = leftTree.host.querySelector<HTMLElement>(
      '.simple-mind-node[data-node-id="n1"]',
    )!;
    expect(treeRoot.querySelector(".simple-mind-add.add-left")).not.toBeNull();
    expect(treeRoot.querySelector(".simple-mind-add.add-right")).toBeNull();
    leftTree.canvas.destroy();
    leftTree.host.remove();

    const org = createCanvas("---\nmindmap:\n  layout: org\n---\n# Root\n- A\n");
    const orgRoot = org.host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;
    expect(orgRoot.querySelector(".simple-mind-add.add-down")).not.toBeNull();
    expect(orgRoot.querySelector(".simple-mind-add.add-left")).toBeNull();
    org.canvas.destroy();
    org.host.remove();
  });

  it("draws chevron icons and a node count when collapsed", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n  - A1\n  - A2\n- B\n");
    const root = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;
    const branch = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n2"]')!;
    const rootLeft = root.querySelector<HTMLButtonElement>(".simple-mind-collapse.collapse-left")!;
    const rootRight = root.querySelector<HTMLButtonElement>(
      ".simple-mind-collapse.collapse-right",
    )!;
    const branchCollapse = branch.querySelector<HTMLButtonElement>(".simple-mind-collapse")!;

    expect(rootLeft.dataset.icon).toBe("chevron-right");
    expect(rootRight.dataset.icon).toBe("chevron-left");
    expect(branchCollapse.dataset.icon).toBe("chevron-right");
    expect(branchCollapse.querySelector("svg.simple-mind-icon")).not.toBeNull();
    branchCollapse.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(branchCollapse.textContent).toBe("2");
    expect(branchCollapse.dataset.icon).toBeUndefined();
    expect(branchCollapse.classList.contains("is-count")).toBe(true);
    expect(branchCollapse.dataset.collapsed).toBe("true");
    expect(branch.querySelector(".simple-mind-add")).toBeNull();

    canvas.destroy();
    host.remove();

    const org = createCanvas("---\nmindmap:\n  layout: org\n---\n# Root\n- A\n- B\n");
    const orgRoot = org.host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;
    expect(orgRoot.querySelector<HTMLButtonElement>(".simple-mind-collapse")?.dataset.icon).toBe(
      "chevron-up",
    );
    org.canvas.destroy();
    org.host.remove();
  });

  it("colors node controls with their connector colors", () => {
    const settings = { ...DEFAULT_SETTINGS, defaultTheme: PAPER_THEME.id };
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n", settings);
    const root = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;
    const leftCollapse = root.querySelector<HTMLButtonElement>(
      ".simple-mind-collapse.collapse-left",
    )!;
    const rightCollapse = root.querySelector<HTMLButtonElement>(
      ".simple-mind-collapse.collapse-right",
    )!;
    const leftAdd = root.querySelector<HTMLButtonElement>(".simple-mind-add.add-left")!;
    const rightAdd = root.querySelector<HTMLButtonElement>(".simple-mind-add.add-right")!;

    expect(leftCollapse.style.getPropertyValue("--sm-control-bg")).toBe(
      PAPER_THEME.light.branch.palette[0],
    );
    expect(rightCollapse.style.getPropertyValue("--sm-control-bg")).toBe(
      PAPER_THEME.light.branch.palette[1],
    );
    expect(leftAdd.style.getPropertyValue("--sm-control-bg")).toBe(
      PAPER_THEME.light.branch.palette[0],
    );
    expect(rightAdd.style.getPropertyValue("--sm-control-bg")).toBe(
      PAPER_THEME.light.branch.palette[1],
    );
    expect(leftCollapse.style.getPropertyValue("--sm-control-text")).toMatch(/^#(111111|ffffff)$/);

    canvas.destroy();
    host.remove();
  });

  it("adds a child on the side of the clicked floating button", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n- B\n");
    const root = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;

    root
      .querySelector(".simple-mind-add.add-left")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const leftInput = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor")!;
    expect(leftInput).not.toBeNull();
    leftInput.value = "Left child";
    leftInput.dispatchEvent(new FocusEvent("blur"));

    expect(onChange).toHaveBeenCalledOnce();
    expect(canvas.getSource()).toContain('- Left child <!-- sm:{"side":"left"} -->');
    const leftNode = Array.from(host.querySelectorAll<HTMLElement>(".simple-mind-node")).find(
      (element) => element.textContent?.includes("Left child"),
    )!;
    expect(leftNode.classList.contains("side-left")).toBe(true);

    root
      .querySelector(".simple-mind-add.add-right")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const rightInput = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor")!;
    rightInput.value = "Right child";
    rightInput.dispatchEvent(new FocusEvent("blur"));

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(canvas.getSource()).toContain('- Right child <!-- sm:{"side":"right"} -->');

    canvas.destroy();
    host.remove();
  });

  it("shows a line-numbered banner for invalid source", () => {
    const { host, canvas } = createCanvas("# Root\nhello\n");
    const banner = host.querySelector<HTMLElement>(".simple-mind-banner");

    expect(banner?.hidden).toBe(false);
    expect(banner?.textContent).toContain("line 2");
    expect(host.querySelectorAll(".simple-mind-node")).toHaveLength(1);

    canvas.destroy();
    host.remove();
  });

  it("clears the canvas when the root is missing", () => {
    const { host, canvas } = createCanvas("hello\n");

    expect(host.querySelectorAll(".simple-mind-node")).toHaveLength(0);
    expect(host.querySelector<HTMLElement>(".simple-mind-banner")?.hidden).toBe(false);

    canvas.destroy();
    host.remove();
  });

  it("captures and restores pan, zoom, and selection", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    const captured = canvas.getViewState();
    expect(captured.selectedId).toBe("n2");

    canvas.setSource("# Root\n- A\n");
    expect(canvas.getSelectedId()).toBeNull();

    canvas.setViewState({ ...captured, x: 42, y: -13, scale: 1.5 });
    expect(canvas.getSelectedId()).toBe("n2");
    expect(canvas.getViewState()).toMatchObject({ x: 42, y: -13, scale: 1.5, selectedId: "n2" });

    canvas.setSource("# Root\n- A\n");
    canvas.setViewState({ x: 0, y: 0, scale: 1, selectedId: "gone" });
    expect(canvas.getSelectedId()).toBeNull();
    expect(canvas.getViewState()).toMatchObject({ x: 0, y: 0, scale: 1 });

    canvas.destroy();
    host.remove();
  });

  it("invokes the source action from the floating menu", () => {
    const { host, canvas, onSource } = createCanvas("# Root\n");
    const sourceButton = host.querySelector<HTMLButtonElement>(
      '.simple-mind-menu button[aria-label="Source"]',
    );

    sourceButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSource).toHaveBeenCalledOnce();

    canvas.destroy();
    host.remove();
  });

  it("floats icon buttons over the canvas and toggles the panel", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const menu = host.querySelector(".simple-mind-canvas-host > .simple-mind-menu")!;
    const buttons = Array.from(menu.querySelectorAll("button"));
    const sidebar = host.querySelector<HTMLElement>(".simple-mind-sidebar")!;

    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Fit",
      "Style",
      "Add summary",
      "Export",
      "Source",
    ]);
    expect(buttons.map((button) => button.dataset.icon)).toEqual([
      "fit",
      "style",
      "summary",
      "export",
      "source",
    ]);
    expect(menu.closest(".simple-mind-canvas")).toBeNull();
    expect(host.querySelector(".simple-mind-toolbar")).toBeNull();

    const style = buttons[1];
    expect(style.getAttribute("aria-pressed")).toBe("true");
    expect(sidebar.classList.contains("is-collapsed")).toBe(false);
    style.click();
    expect(sidebar.classList.contains("is-collapsed")).toBe(true);
    expect(style.getAttribute("aria-pressed")).toBe("false");
    style.click();
    expect(sidebar.classList.contains("is-collapsed")).toBe(false);
    expect(style.classList.contains("is-active")).toBe(true);

    canvas.destroy();
    host.remove();
  });

  it("adds a child through the inline editor and emits source", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    pressKey(host.querySelector(".simple-mind-canvas"), "Tab");

    const input = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor");
    expect(input).not.toBeNull();
    input!.value = "New child";
    input!.dispatchEvent(new FocusEvent("blur"));

    expect(onChange).toHaveBeenCalledOnce();
    expect(canvas.getSource()).toContain("- A\n  - New child");
    expect(host.querySelectorAll(".simple-mind-node")).toHaveLength(3);

    canvas.destroy();
    host.remove();
  });

  it("starts an empty single-line editor without a placeholder", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    pressKey(host.querySelector(".simple-mind-canvas"), "Tab");

    const input = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor");
    expect(input?.value).toBe("");
    expect(input?.placeholder).toBe("");
    expect(input?.style.width).toBe("120px");
    expect(Number.parseFloat(input?.style.height ?? "0")).toBeLessThanOrEqual(33);

    canvas.destroy();
    host.remove();
  });

  it("commits on Enter and immediately starts a sibling editor", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    pressKey(host.querySelector(".simple-mind-canvas"), "Tab");

    const input = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor");
    input!.value = "First";
    pressKey(input, "Enter");

    expect(onChange).toHaveBeenCalledOnce();
    expect(canvas.getSource()).toContain("- A\n  - First");
    const nextInput = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor");
    expect(nextInput).not.toBeNull();
    expect(nextInput?.value).toBe("");
    expect(document.activeElement).toBe(nextInput);

    canvas.destroy();
    host.remove();
  });

  it("commits on Tab and immediately starts a child editor", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    pressKey(host.querySelector(".simple-mind-canvas"), "Tab");

    const input = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor");
    input!.value = "Parent";
    pressKey(input, "Tab");

    expect(onChange).toHaveBeenCalledOnce();
    expect(canvas.getSource()).toContain("- A\n  - Parent");
    const nextInput = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor");
    expect(nextInput).not.toBeNull();
    expect(nextInput?.value).toBe("");
    expect(document.activeElement).toBe(nextInput);

    canvas.destroy();
    host.remove();
  });

  it("renames a node through double-click editing", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n");
    const node = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n2"]');
    node?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

    const input = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor");
    expect(input?.value).toBe("A");
    input!.value = "Renamed";
    pressKey(input, "Enter");

    expect(onChange).toHaveBeenCalledOnce();
    expect(canvas.getSource()).toContain("- Renamed");
    expect(host.textContent).toContain("Renamed");

    canvas.destroy();
    host.remove();
  });

  it("deletes a node and restores it with undo", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n- B\n");
    selectNode(host, "n2");
    const canvasEl = host.querySelector(".simple-mind-canvas");
    pressKey(canvasEl, "Delete");

    expect(canvas.getSource()).not.toContain("- A");
    expect(onChange).toHaveBeenCalledOnce();

    pressKey(canvasEl, "z", { ctrlKey: true });

    expect(canvas.getSource()).toContain("- A");
    expect(onChange).toHaveBeenCalledTimes(2);

    canvas.destroy();
    host.remove();
  });

  it("copies and pastes a subtree with keyboard shortcuts", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n  - A1\n- B\n");
    const canvasEl = host.querySelector(".simple-mind-canvas");

    selectNode(host, "n2");
    pressKey(canvasEl, "c", { ctrlKey: true });
    selectNode(host, "n4");
    pressKey(canvasEl, "v", { ctrlKey: true });

    expect(onChange).toHaveBeenCalledOnce();
    expect(canvas.getSource()).toContain("- B\n  - A\n    - A1");

    canvas.destroy();
    host.remove();
  });

  it("cuts a subtree and pastes it under another node", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n  - A1\n- B\n");
    const canvasEl = host.querySelector(".simple-mind-canvas");

    selectNode(host, "n2");
    pressKey(canvasEl, "x", { ctrlKey: true });
    expect(canvas.getSource()).not.toContain("- A\n  - A1");
    selectNode(host, "n4");
    pressKey(canvasEl, "v", { ctrlKey: true });

    expect(canvas.getSource()).toContain("- B\n  - A\n    - A1");
    expect(onChange).toHaveBeenCalledTimes(2);

    canvas.destroy();
    host.remove();
  });

  it("protects the root from deletion with a notice", () => {
    const { host, canvas, onChange, onNotice } = createCanvas("# Root\n- A\n");
    selectNode(host, "n1");
    pressKey(host.querySelector(".simple-mind-canvas"), "Delete");

    expect(onNotice).toHaveBeenCalledWith("The root node cannot be deleted.");
    expect(onChange).not.toHaveBeenCalled();
    expect(canvas.getSource()).toContain("# Root");

    canvas.destroy();
    host.remove();
  });

  it("applies the theme selected in frontmatter", () => {
    const { host, canvas } = createCanvas("---\nmindmap:\n  theme: nord\n---\n# Root\n- A\n");

    expect(host.querySelector(".simple-mind-map")?.getAttribute("data-simple-mind-theme")).toBe(
      "nord",
    );

    canvas.destroy();
    host.remove();
  });

  it("switches theme from the sidebar and writes frontmatter", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n");
    const select = host.querySelector<HTMLSelectElement>(".simple-mind-sidebar-theme");

    expect(select).not.toBeNull();
    select!.value = "nord";
    select!.dispatchEvent(new Event("change", { bubbles: true }));

    expect(onChange).toHaveBeenCalledOnce();
    expect(canvas.getSource()).toContain("theme: nord");
    expect(host.querySelector(".simple-mind-map")?.getAttribute("data-simple-mind-theme")).toBe(
      "nord",
    );

    canvas.destroy();
    host.remove();
  });

  it("writes per-file layout and connector-shape overrides from the sidebar", () => {
    const { host, canvas, onChange } = createCanvas("# Root\n- A\n");
    const layoutTiles = tiles(host, "Type");
    const connectorTiles = tiles(host, "Shape");

    expect(layoutTiles.map((tile) => tile.dataset.value)).toEqual([
      "mindmap",
      "tree-right",
      "tree-left",
      "org",
    ]);
    expect(layoutTiles[0].dataset.icon).toBe("layout-mindmap");
    expect(layoutTiles[0].classList.contains("is-active")).toBe(true);
    expect(connectorTiles.map((tile) => tile.dataset.icon)).toEqual([
      "connector-curve",
      "connector-orthogonal",
    ]);
    const themeConnector = connectorTiles.find((tile) => tile.classList.contains("is-active"))!;
    const otherConnector = connectorTiles.find((tile) => tile !== themeConnector)!;

    layoutTiles[3].click();
    otherConnector.click();

    expect(onChange).toHaveBeenCalledTimes(2);
    expect(canvas.getSource()).toContain("layout: org");
    expect(canvas.getSource()).toContain(`connectorStyle: ${otherConnector.dataset.value}`);
    expect(layoutTiles[3].classList.contains("is-active")).toBe(true);
    expect(layoutTiles[0].classList.contains("is-active")).toBe(false);

    themeConnector.click();
    expect(canvas.getSource()).not.toContain("connectorStyle");
    expect(themeConnector.classList.contains("is-active")).toBe(true);

    canvas.destroy();
    host.remove();
  });

  it("keeps node and text controls in one panel with no tabs", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const paneButtons = Array.from(
      host.querySelectorAll<HTMLButtonElement>(".simple-mind-sidebar-pane button"),
    );

    expect(host.querySelectorAll(".simple-mind-sidebar-pane")).toHaveLength(1);
    expect(host.querySelector(".simple-mind-sidebar-font-family")).toBeNull();
    expect(
      paneButtons.filter((button) => /^(Style|Text)$/.test(button.textContent ?? "")),
    ).toHaveLength(0);
    expect(host.querySelector(".simple-mind-sidebar-node-fill")).not.toBeNull();
    expect(host.querySelector(".simple-mind-sidebar-line-height")).not.toBeNull();

    canvas.destroy();
    host.remove();
  });

  it("keeps the theme title, select, and settings gear on one row", () => {
    const opened = vi.fn();
    const { host, canvas } = createCanvas("# Root\n- A\n", DEFAULT_SETTINGS, {
      onOpenSettings: opened,
    });
    const row = host.querySelector(".simple-mind-sidebar-theme-row")!;
    const section = host.querySelector(".simple-mind-sidebar-section")!;

    expect(row.querySelector(".simple-mind-sidebar-section-title")?.textContent).toBe("Theme");
    expect(row.querySelector("select.simple-mind-sidebar-theme")).not.toBeNull();
    expect(section.querySelector("h4")).toBeNull();
    expect(
      Array.from(host.querySelectorAll("button")).some(
        (button) => button.textContent === "Manage themes",
      ),
    ).toBe(false);

    const gear = row.querySelector<HTMLButtonElement>(".simple-mind-sidebar-gear")!;
    expect(gear.dataset.icon).toBe("settings");
    gear.click();
    expect(opened).toHaveBeenCalledTimes(1);

    canvas.destroy();
    host.remove();
  });

  it("keeps gap, node width, and connector color out of the sidebar", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const labels = Array.from(host.querySelectorAll(".simple-mind-sidebar-row > span")).map(
      (label) => label.textContent,
    );

    expect(labels).not.toContain("Horizontal gap");
    expect(labels).not.toContain("Maximum node width");
    expect(labels).not.toContain("Color");
    expect(labels).not.toContain("Thickness");
    expect(labels).toContain("Shape");

    canvas.destroy();
    host.remove();
  });

  it("requires a selection before editing node and text styles", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const shapeTiles = tiles(host, "Node shape");
    const fill = host.querySelector<HTMLInputElement>(".simple-mind-sidebar-node-fill")!;
    const width = stepper(host, "node-border-width");
    const hint = host.querySelector<HTMLElement>(".simple-mind-sidebar-hint")!;

    expect(shapeTiles.every((tile) => tile.disabled)).toBe(true);
    expect(fill.disabled).toBe(true);
    expect(width.input.disabled).toBe(true);
    expect(width.up.disabled).toBe(true);
    expect(width.down.disabled).toBe(true);
    expect(hint.hidden).toBe(false);

    selectNode(host, "n2");
    expect(shapeTiles.every((tile) => !tile.disabled)).toBe(true);
    expect(fill.disabled).toBe(false);
    expect(width.input.disabled).toBe(false);
    expect(width.up.disabled).toBe(false);
    expect(width.down.disabled).toBe(false);
    expect(hint.hidden).toBe(true);

    canvas.destroy();
    host.remove();
  });

  it("shows node shape as pictogram tiles that follow the theme by default", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    const shapeTiles = tiles(host, "Node shape");

    expect(shapeTiles.map((tile) => tile.dataset.icon)).toEqual([
      "shape-rounded",
      "shape-pill",
      "shape-line",
      "shape-plain",
    ]);
    expect(host.querySelector(".simple-mind-sidebar-segment [data-icon='reset']")).toBeNull();
    const themeShape = shapeTiles.find((tile) => tile.classList.contains("is-active"))!;
    const otherShape = shapeTiles.find((tile) => tile !== themeShape)!;

    otherShape.click();
    expect(canvas.getSource()).toContain(`<!-- sm:{"shape":"${otherShape.dataset.value}"} -->`);
    expect(otherShape.getAttribute("aria-pressed")).toBe("true");

    themeShape.click();
    expect(canvas.getSource()).not.toContain("<!-- sm:");
    expect(themeShape.classList.contains("is-active")).toBe(true);

    canvas.destroy();
    host.remove();
  });

  it("shows the theme value in steppers and clears the override when it matches", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    const fontSize = stepper(host, "font-size");
    const initial = Number(fontSize.input.value);

    expect(initial).toBeGreaterThan(0);
    expect(host.querySelector(".simple-mind-sidebar-stepper [data-icon='reset']")).toBeNull();

    fontSize.up.click();
    expect(fontSize.input.value).toBe(String(initial + 1));
    expect(canvas.getSource()).toContain(`"fontSize":${initial + 1}`);

    fontSize.down.click();
    expect(fontSize.input.value).toBe(String(initial));
    expect(canvas.getSource()).not.toContain("<!-- sm:");

    commitNumber(fontSize.input, "99");
    expect(fontSize.input.value).toBe("32");
    expect(canvas.getSource()).toContain('"fontSize":32');

    commitNumber(fontSize.input, "");
    expect(fontSize.input.value).toBe("32");

    canvas.destroy();
    host.remove();
  });

  it("groups bold, italic, alignment under one text-style row", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    const styleTiles = tiles(host, "Text style");
    const alignTiles = tiles(host, "Text alignment");
    const stack = host.querySelector(".simple-mind-sidebar-stack")!;
    const labels = Array.from(host.querySelectorAll(".simple-mind-sidebar-row > span")).map(
      (label) => label.textContent,
    );

    expect(styleTiles.map((tile) => tile.dataset.icon)).toEqual(["bold", "italic", "underline"]);
    expect(styleTiles[0].closest(".simple-mind-sidebar-stack")).toBe(stack);
    expect(alignTiles[0].closest(".simple-mind-sidebar-stack")).toBe(stack);
    expect(host.querySelectorAll(".simple-mind-sidebar-segment.is-bare")).toHaveLength(2);
    expect(labels).toContain("Text style");
    expect(labels).not.toContain("Bold");
    expect(labels).not.toContain("Text alignment");

    const [bold, italic] = styleTiles;
    bold.click();
    expect(canvas.getSource()).toContain('"bold":true');
    expect(bold.getAttribute("aria-pressed")).toBe("true");

    italic.click();
    expect(canvas.getSource()).toContain('"italic":true');
    expect(italic.getAttribute("aria-pressed")).toBe("true");

    bold.click();
    expect(canvas.getSource()).toContain('"bold":false');
    expect(bold.getAttribute("aria-pressed")).toBe("false");
    expect(italic.getAttribute("aria-pressed")).toBe("true");

    canvas.destroy();
    host.remove();
  });

  it("shows text alignment as three icon tiles that clear on the second click", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    const alignTiles = tiles(host, "Text alignment");

    expect(alignTiles.map((tile) => tile.dataset.value)).toEqual(["left", "center", "right"]);
    expect(alignTiles[1].classList.contains("is-active")).toBe(true);
    expect(alignTiles[0].querySelector("svg.simple-mind-icon")).not.toBeNull();

    alignTiles[0].click();
    expect(canvas.getSource()).toContain('- A <!-- sm:{"textAlign":"left"} -->');
    expect(alignTiles[0].getAttribute("aria-pressed")).toBe("true");
    expect(alignTiles[1].getAttribute("aria-pressed")).toBe("false");

    alignTiles[0].click();
    expect(canvas.getSource()).not.toContain("textAlign");
    expect(alignTiles[1].getAttribute("aria-pressed")).toBe("true");

    canvas.destroy();
    host.remove();
  });

  it("writes node and text overrides to the selected node", async () => {
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n");
    selectNode(host, "n2");
    const change = (selector: string, value: string): void => {
      const input = host.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };

    tiles(host, "Node shape")[1].click();
    change(".simple-mind-sidebar-node-fill", "#112233");
    change(".simple-mind-sidebar-node-border", "#223344");
    change(".simple-mind-sidebar-node-border-width", "3");
    change(".simple-mind-sidebar-font-size", "16");
    change(".simple-mind-sidebar-text-color", "#778899");
    for (const tile of tiles(host, "Text style")) tile.click();
    tiles(host, "Text alignment")[2].click();
    change(".simple-mind-sidebar-line-height", "1.8");

    const source = canvas.getSource();
    expect(source).toContain(
      '- A <!-- sm:{"shape":"pill","fill":"#112233","borderColor":"#223344","borderWidth":3,"fontSize":16,"textColor":"#778899","bold":true,"italic":true,"underline":true,"textAlign":"right","lineHeight":1.8} -->',
    );
    expect(source).toContain("- B\n");
    expect(source).not.toContain("- B <!-- sm:");

    await nextFrame();
    const node = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n2"]')!;
    expect(node.classList.contains("shape-pill")).toBe(true);
    expect(node.style.getPropertyValue("--sm-node-bg")).toBe("#112233");
    expect(node.style.getPropertyValue("--sm-node-border")).toBe("#223344");
    expect(node.style.getPropertyValue("--sm-node-border-width")).toBe("3px");
    expect(node.style.getPropertyValue("--sm-font-size")).toBe("16px");
    expect(node.style.fontWeight).toBe("600");
    expect(node.style.getPropertyValue("--sm-font-style")).toBe("italic");
    expect(node.style.getPropertyValue("--sm-line-height")).toBe("1.8");
    expect(node.style.getPropertyValue("--sm-text-align")).toBe("right");
    expect(node.style.getPropertyValue("--sm-text-decoration")).toBe("underline");

    canvas.destroy();
    host.remove();
  });

  it("styles the root through the H1 line", async () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n1");
    const fill = host.querySelector<HTMLInputElement>(".simple-mind-sidebar-node-fill")!;
    fill.value = "#ff0000";
    fill.dispatchEvent(new Event("change", { bubbles: true }));

    expect(canvas.getSource()).toContain('# Root <!-- sm:{"fill":"#ff0000"} -->');
    await nextFrame();
    const root = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;
    expect(root.style.getPropertyValue("--sm-root-bg")).toBe("#ff0000");

    canvas.destroy();
    host.remove();
  });

  it("draws continuous style input once per frame", async () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    const renderer = (
      canvas as unknown as { renderer: { render: (doc: unknown, options?: unknown) => void } }
    ).renderer;
    const renderSpy = vi.spyOn(renderer, "render");
    const fill = host.querySelector<HTMLInputElement>(".simple-mind-sidebar-node-fill")!;

    renderSpy.mockClear();
    for (const value of ["#111111", "#222222", "#333333"]) {
      fill.value = value;
      fill.dispatchEvent(new Event("change", { bubbles: true }));
    }

    expect(canvas.getSource()).toContain('<!-- sm:{"fill":"#333333"} -->');
    expect(renderSpy).not.toHaveBeenCalled();

    await nextFrame();
    expect(renderSpy).toHaveBeenCalledTimes(1);
    const node = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n2"]')!;
    expect(node.style.getPropertyValue("--sm-node-bg")).toBe("#333333");

    renderSpy.mockRestore();
    canvas.destroy();
    host.remove();
  });

  it("clears a node color override back to the theme value", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");
    const input = host.querySelector<HTMLInputElement>(".simple-mind-sidebar-node-fill")!;
    const reset = input.nextElementSibling as HTMLButtonElement;

    expect(reset.disabled).toBe(true);
    input.value = "#112233";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(reset.disabled).toBe(false);
    expect(canvas.getSource()).toContain('<!-- sm:{"fill":"#112233"} -->');

    reset.click();
    expect(reset.disabled).toBe(true);
    expect(canvas.getSource()).not.toContain("<!-- sm:");

    canvas.destroy();
    host.remove();
  });

  it("applies global connector color and thickness", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      defaultConnectorColor: "#445566",
      defaultLineWidth: 4,
    };
    const { host, canvas } = createCanvas("# Root\n- A\n", settings);

    expect(host.querySelector(".simple-mind-edge")?.getAttribute("stroke")).toBe("#445566");
    expect(
      host
        .querySelector<HTMLElement>(".simple-mind-map")
        ?.style.getPropertyValue("--sm-edge-width"),
    ).toBe("4");

    canvas.destroy();
    host.remove();
  });

  it("applies the global default font to maps without a font override", () => {
    const settings = { ...DEFAULT_SETTINGS, defaultFontFamily: "Georgia, serif" };
    const { host, canvas } = createCanvas("# Root\n- A\n", settings);

    expect(
      host.querySelector<HTMLElement>(".simple-mind-map")?.style.getPropertyValue("--sm-font"),
    ).toBe("Georgia, serif");

    canvas.destroy();
    host.remove();
  });

  it("refreshes the light and dark variants of a custom theme", () => {
    const settings = { ...DEFAULT_SETTINGS, defaultTheme: PAPER_THEME.id };
    const { host, canvas } = createCanvas("# Root\n- A\n", settings);
    const root = host.querySelector<HTMLElement>(".simple-mind-map");
    selectNode(host, "n2");
    const fill = host.querySelector<HTMLInputElement>(".simple-mind-sidebar-node-fill")!;

    document.body.classList.add("theme-dark");
    canvas.refreshTheme();
    expect(root?.style.getPropertyValue("--sm-canvas-bg")).toBe(PAPER_THEME.dark.canvasBackground);
    expect(fill.value).toBe(PAPER_THEME.dark.node.background);

    document.body.classList.remove("theme-dark");
    canvas.refreshTheme();
    expect(root?.style.getPropertyValue("--sm-canvas-bg")).toBe(PAPER_THEME.light.canvasBackground);
    expect(fill.value).toBe(PAPER_THEME.light.node.background);

    canvas.destroy();
    host.remove();
  });

  it("does not collapse a node on Space", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n  - A1\n- B\n");
    selectNode(host, "n2");
    pressKey(host.querySelector(".simple-mind-canvas"), " ");

    expect(host.querySelectorAll(".simple-mind-node")).toHaveLength(4);

    canvas.destroy();
    host.remove();
  });

  it("starts appending on Space and replacing on a typed character", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const canvasEl = host.querySelector(".simple-mind-canvas");
    selectNode(host, "n2");

    pressKey(canvasEl, " ");
    let input = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor")!;
    expect(input.value).toBe("A");
    expect(input.selectionStart).toBe(1);
    expect(input.selectionEnd).toBe(1);
    pressKey(input, "Escape");

    selectNode(host, "n2");
    pressKey(canvasEl, "Z");
    input = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor")!;
    expect(input.value).toBe("Z");

    canvas.destroy();
    host.remove();
  });

  it("deletes a node when its label is cleared, but keeps the root", () => {
    const { host, canvas, onChange, onNotice } = createCanvas("# Root\n- A\n");
    const canvasEl = host.querySelector(".simple-mind-canvas");

    selectNode(host, "n2");
    pressKey(canvasEl, "F2");
    const input = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor")!;
    input.value = "";
    pressKey(input, "Enter");
    expect(onChange).toHaveBeenCalledOnce();
    expect(canvas.getSource()).not.toContain("- A");
    expect(host.querySelectorAll(".simple-mind-node")).toHaveLength(1);

    selectNode(host, "n1");
    pressKey(canvasEl, "F2");
    const rootInput = host.querySelector<HTMLTextAreaElement>(".simple-mind-inline-editor")!;
    rootInput.value = "";
    pressKey(rootInput, "Enter");
    expect(onNotice).toHaveBeenCalledWith("A node label cannot be empty.");
    expect(canvas.getSource()).toContain("# Root");

    canvas.destroy();
    host.remove();
  });

  it("disables editing when source errors exist", () => {
    const { host, canvas, onChange, onNotice } = createCanvas("# Root\nhello\n");
    selectNode(host, "n1");

    pressKey(host.querySelector(".simple-mind-canvas"), "Tab");
    expect(onNotice).toHaveBeenCalledWith("Fix the source errors before editing.");
    expect(onChange).not.toHaveBeenCalled();

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas inline images", () => {
  it("opens a lightbox and closes it with Escape or a backdrop click", () => {
    const resources = {
      noteExists: () => true,
      imageSource: (target: string) => `vault://${target}`,
      openNote: vi.fn(),
      previewNote: vi.fn(),
      suggest: () => [],
    };
    const { host, canvas } = createCanvas("# Root\n- ![[photo.png]]\n", DEFAULT_SETTINGS, {
      inlineResources: resources,
    });
    const image = host.querySelector<HTMLImageElement>(".simple-mind-inline-image");
    expect(image).not.toBeNull();

    image?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const overlay = host.querySelector<HTMLElement>(".simple-mind-lightbox");
    expect(overlay).not.toBeNull();
    expect(overlay?.querySelector("img")?.getAttribute("src")).toBe("vault://photo.png");

    overlay?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(host.querySelector(".simple-mind-lightbox")).toBeNull();

    image?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const reopened = host.querySelector<HTMLElement>(".simple-mind-lightbox");
    reopened?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(host.querySelector(".simple-mind-lightbox")).toBeNull();

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas multi-selection", () => {
  it("selects every visible node with Ctrl+A and deletes them together", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n- C\n");
    const canvasEl = host.querySelector<HTMLElement>(".simple-mind-canvas")!;

    canvasEl.dispatchEvent(
      new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true }),
    );
    expect(canvas.getSelectedIds()).toHaveLength(4);
    expect(host.querySelectorAll(".simple-mind-node.is-selected")).toHaveLength(4);
    expect(canvas.canDeleteSelected()).toBe(true);

    canvas.deleteSelected();
    expect(canvas.getSource()).not.toContain("- A");
    expect(canvas.getSource()).not.toContain("- B");
    expect(canvas.getSource()).toContain("# Root");

    canvas.destroy();
    host.remove();
  });
  it("marquees visible nodes when a modifier is held", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n");
    const canvasEl = host.querySelector<HTMLElement>(".simple-mind-canvas")!;
    canvasEl.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 800,
        bottom: 600,
        width: 800,
        height: 600,
        toJSON: () => ({}),
      }) as DOMRect;
    canvas.fit();

    canvasEl.dispatchEvent(
      new MouseEvent("pointerdown", {
        button: 0,
        ctrlKey: true,
        clientX: 0,
        clientY: 0,
        bubbles: true,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 800, clientY: 600, bubbles: true }),
    );
    expect(host.querySelector(".simple-mind-marquee")).not.toBeNull();
    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 800, clientY: 600, bubbles: true }),
    );

    expect(host.querySelector(".simple-mind-marquee")).toBeNull();
    canvasEl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(canvas.getSelectedIds()).toHaveLength(3);

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas root dragging", () => {
  it("pans the map when the root node is dragged", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const root = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;
    const before = canvas.getViewState();

    root.dispatchEvent(
      new MouseEvent("pointerdown", { button: 0, clientX: 100, clientY: 100, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 140, clientY: 130, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 140, clientY: 130, bubbles: true }),
    );

    const after = canvas.getViewState();
    expect(after.x - before.x).toBe(40);
    expect(after.y - before.y).toBe(30);

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas node dragging", () => {
  it("moves a dragged child after another node", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n- C\n");
    const a = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n2"]')!;
    const b = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n4"]')!;
    a.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 120,
      bottom: 40,
      width: 120,
      height: 40,
      toJSON: () => ({}),
    });
    document.elementsFromPoint = () => [a];

    b.dispatchEvent(
      new MouseEvent("pointerdown", { button: 0, clientX: 100, clientY: 100, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 140, clientY: 130, bubbles: true }),
    );

    expect(a.classList.contains("is-drop-target")).toBe(true);
    expect(a.classList.contains("is-drop-after")).toBe(true);

    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 140, clientY: 130, bubbles: true }),
    );

    expect(canvas.getSource()).toContain("- A\n- C\n- B");

    canvas.destroy();
    host.remove();
  });

  it("nests a dragged child when the pointer is over the middle of a node", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n- C\n");
    const a = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n2"]')!;
    const c = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n4"]')!;
    a.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 120,
      bottom: 40,
      width: 120,
      height: 40,
      toJSON: () => ({}),
    });
    document.elementsFromPoint = () => [a];

    c.dispatchEvent(
      new MouseEvent("pointerdown", { button: 0, clientX: 100, clientY: 100, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 140, clientY: 20, bubbles: true }),
    );

    expect(a.classList.contains("is-drop-target")).toBe(true);
    expect(a.classList.contains("is-drop-before")).toBe(false);
    expect(a.classList.contains("is-drop-after")).toBe(false);

    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 140, clientY: 20, bubbles: true }));

    expect(canvas.getSource()).toContain("- A\n  - C\n- B");

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas empty-canvas box selection", () => {
  it("previews and selects nodes on a plain empty-canvas drag", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n");
    const canvasEl = host.querySelector<HTMLElement>(".simple-mind-canvas")!;
    canvasEl.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 800,
        bottom: 600,
        width: 800,
        height: 600,
        toJSON: () => ({}),
      }) as DOMRect;
    canvas.fit();

    canvasEl.dispatchEvent(
      new MouseEvent("pointerdown", { button: 0, clientX: 0, clientY: 0, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 800, clientY: 600, bubbles: true }),
    );
    expect(host.querySelectorAll(".simple-mind-node.is-marquee-hit")).toHaveLength(3);

    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 800, clientY: 600, bubbles: true }),
    );

    expect(host.querySelectorAll(".simple-mind-node.is-marquee-hit")).toHaveLength(0);
    expect(canvas.getSelectedIds()).toHaveLength(3);

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas alt-drag panning", () => {
  it("pans with Alt+left drag", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const canvasEl = host.querySelector<HTMLElement>(".simple-mind-canvas")!;
    canvasEl.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 800,
        bottom: 600,
        width: 800,
        height: 600,
        toJSON: () => ({}),
      }) as DOMRect;
    canvas.fit();
    const before = canvas.getViewState();

    canvasEl.dispatchEvent(
      new MouseEvent("pointerdown", {
        button: 0,
        altKey: true,
        clientX: 100,
        clientY: 100,
        bubbles: true,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 150, clientY: 120, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 150, clientY: 120, bubbles: true }),
    );

    const after = canvas.getViewState();
    expect(after.x - before.x).toBe(50);
    expect(after.y - before.y).toBe(20);
    expect(host.querySelector(".simple-mind-marquee")).toBeNull();

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas image node dragging", () => {
  it("reparents an image node and does not open its lightbox", () => {
    const resources = {
      noteExists: () => true,
      imageSource: (target: string) => `vault://${target}`,
      openNote: vi.fn(),
      previewNote: vi.fn(),
      suggest: () => [],
    };
    const { host, canvas } = createCanvas("# Root\n- ![[photo.png]]\n- A\n", DEFAULT_SETTINGS, {
      inlineResources: resources,
    });
    const imageNode = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n2"]')!;
    const target = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n3"]')!;
    const image = imageNode.querySelector<HTMLImageElement>(".simple-mind-inline-image")!;
    target.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: 120,
      bottom: 40,
      width: 120,
      height: 40,
      toJSON: () => ({}),
    });
    document.elementsFromPoint = () => [target];

    image.dispatchEvent(
      new MouseEvent("pointerdown", { button: 0, clientX: 100, clientY: 100, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 140, clientY: 130, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 140, clientY: 130, bubbles: true }),
    );

    expect(canvas.getSource()).toContain("- A\n- ![[photo.png]]");
    image.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(host.querySelector(".simple-mind-lightbox")).toBeNull();

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas text style actions", () => {
  it("toggles text styles and alignment on the selected node", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    selectNode(host, "n2");

    canvas.toggleBoldStyle();
    expect(canvas.getSource()).toContain('"bold":true');
    canvas.toggleBoldStyle();
    expect(canvas.getSource()).toContain('"bold":false');

    canvas.toggleItalicStyle();
    expect(canvas.getSource()).toContain('"italic":true');
    canvas.toggleUnderlineStyle();
    expect(canvas.getSource()).toContain('"underline":true');

    canvas.setTextAlign("center");
    expect(canvas.getSource()).toContain('"textAlign":"center"');
    canvas.setTextAlign("left");
    expect(canvas.getSource()).toContain('"textAlign":"left"');
    canvas.setTextAlign("right");
    expect(canvas.getSource()).toContain('"textAlign":"right"');

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas root selection", () => {
  it("selects the root on a click and still pans when dragged", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const root = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n1"]')!;
    const canvasEl = host.querySelector<HTMLElement>(".simple-mind-canvas")!;
    canvasEl.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 800,
        bottom: 600,
        width: 800,
        height: 600,
        toJSON: () => ({}),
      }) as DOMRect;
    canvas.fit();

    root.dispatchEvent(
      new MouseEvent("pointerdown", { button: 0, clientX: 100, clientY: 100, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 100, clientY: 100, bubbles: true }),
    );
    root.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(canvas.getSelectedId()).toBe("n1");

    const before = canvas.getViewState();
    root.dispatchEvent(
      new MouseEvent("pointerdown", { button: 0, clientX: 100, clientY: 100, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 140, clientY: 130, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 140, clientY: 130, bubbles: true }),
    );
    const after = canvas.getViewState();
    expect(after.x - before.x).toBe(40);
    expect(after.y - before.y).toBe(30);

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas multi-selection styles", () => {
  it("applies a text style to every selected node", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n- B\n");
    const canvasEl = host.querySelector<HTMLElement>(".simple-mind-canvas")!;
    canvasEl.dispatchEvent(
      new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true }),
    );

    canvas.toggleBoldStyle();
    const boldMarkers = canvas.getSource().match(/"bold":true/g) ?? [];
    expect(boldMarkers.length).toBe(3);

    canvas.destroy();
    host.remove();
  });
});

describe("MapCanvas node width", () => {
  it("resizes the selected node from its edge handle", () => {
    const { host, canvas } = createCanvas("# Root\n- A\n");
    const node = host.querySelector<HTMLElement>('.simple-mind-node[data-node-id="n2"]')!;
    selectNode(host, "n2");
    const handle = node.querySelector<HTMLElement>(".simple-mind-resize-handle.side-right")!;

    handle.dispatchEvent(
      new MouseEvent("pointerdown", { button: 0, clientX: 200, clientY: 100, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 260, clientY: 100, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointerup", { clientX: 260, clientY: 100, bubbles: true }),
    );

    expect(canvas.getSource()).toMatch(/"width":\d+/);

    canvas.destroy();
    host.remove();
  });
});
