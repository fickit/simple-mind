import { describe, expect, it, vi } from "vitest";
import { parseSource } from "../parser/parser";
import { MapController } from "./MapController";

const BASE = "# Root\n- A\n  - A1\n- B\n";

function setup(source = BASE) {
  const parsed = parseSource(source);
  if (!parsed.document) throw new Error("Fixture did not parse");
  const onChange = vi.fn();
  const controller = new MapController(parsed.document, source, onChange);
  return { controller, document: parsed.document, onChange };
}

describe("MapController", () => {
  it("adds a child and writes canonical source", () => {
    const { controller, document, onChange } = setup();
    const pending = controller.beginAdd("child", document.root.id)!;

    expect(document.root.children).toHaveLength(3);
    expect(controller.getSource()).toBe(BASE);
    expect(onChange).not.toHaveBeenCalled();

    expect(controller.commitAdd(pending.node.id, "New child", pending.previousSource)).toBe(true);
    expect(controller.getSource()).toContain("- New child");
    expect(onChange).toHaveBeenCalledOnce();
    expect(controller.canUndo()).toBe(true);
  });

  it("cancels a pending child without changing source or history", () => {
    const { controller, document, onChange } = setup();
    const pending = controller.beginAdd("child", document.root.id)!;

    controller.cancelAdd(pending.node.id);
    expect(controller.getSource()).toBe(BASE);
    expect(controller.canUndo()).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
    expect(document.root.children).toHaveLength(2);
  });

  it("removes a new node committed with an empty label", () => {
    const { controller, document, onChange } = setup();
    const pending = controller.beginAdd("child", document.root.id)!;

    expect(controller.commitAdd(pending.node.id, "   ", pending.previousSource)).toBe(false);
    expect(controller.getSource()).toBe(BASE);
    expect(controller.canUndo()).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds a sibling after the selected node", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];
    const pending = controller.beginAdd("sibling", a.id)!;

    controller.commitAdd(pending.node.id, "A2", pending.previousSource);
    expect(controller.getSource()).toContain("- A\n  - A1\n- A2\n- B");
  });

  it("adds a child when the root is selected for a sibling command", () => {
    const { controller, document } = setup();
    const pending = controller.beginAdd("sibling", document.root.id)!;

    controller.commitAdd(pending.node.id, "Last", pending.previousSource);
    expect(controller.getSource()).toContain("- B\n- Last");
  });

  it("renames a node and supports undo and redo", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];

    expect(controller.rename(a.id, "Renamed")).toBe(true);
    expect(controller.getSource()).toContain("- Renamed");
    expect(controller.undo()).toBe(true);
    expect(controller.getSource()).toBe(BASE);
    expect(controller.redo()).toBe(true);
    expect(controller.getSource()).toContain("- Renamed");
  });

  it("rejects empty renames", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];

    expect(controller.rename(a.id, " ")).toBe(false);
    expect(controller.getSource()).toBe(BASE);
  });

  it("deletes a node but protects the root", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];

    expect(controller.deleteNode(document.root.id)).toBeNull();
    expect(controller.deleteNode(a.id)).not.toBeNull();
    expect(controller.getSource()).not.toContain("- A");
    expect(controller.getSource()).toContain("- B");
  });

  it("moves a node under another node", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];
    const b = document.root.children[1];

    expect(controller.moveNode(b.id, a.id, "child")).toBe(true);
    expect(controller.getSource()).toContain("- A\n  - A1\n  - B");
    expect(controller.getSource()).not.toContain("\n- B");
  });

  it("moves a node before a sibling", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];
    const b = document.root.children[1];

    expect(controller.moveNode(b.id, a.id, "before")).toBe(true);
    expect(controller.getSource()).toContain("- B\n- A\n  - A1");
  });

  it("rejects moving a node into its own descendant", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];
    const a1 = a.children[0];

    expect(controller.moveNode(a.id, a1.id, "child")).toBe(false);
    expect(controller.getSource()).toBe(BASE);
  });

  it("toggles collapse without changing source or history", () => {
    const { controller, document, onChange } = setup();
    const a = document.root.children[0];

    expect(controller.toggleCollapse(a.id)).toBe(true);
    expect(a.collapsed).toBe(true);
    expect(controller.getSource()).toBe(BASE);
    expect(controller.canUndo()).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("toggles mind-map root sides independently", () => {
    const { controller, document } = setup();
    const root = document.root;

    expect(controller.toggleCollapse(root.id, "left")).toBe(true);
    expect(root.collapsedLeft).toBe(true);
    expect(root.collapsedRight).toBeFalsy();

    expect(controller.toggleCollapse(root.id, "right")).toBe(true);
    expect(root.collapsedLeft).toBe(true);
    expect(root.collapsedRight).toBe(true);

    expect(controller.toggleCollapse(root.id, "left")).toBe(true);
    expect(root.collapsedLeft).toBe(false);
  });

  it("expands a collapsed target when adding a child", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];
    a.collapsed = true;
    const pending = controller.beginAdd("child", a.id)!;

    expect(a.collapsed).toBe(false);
    controller.commitAdd(pending.node.id, "Child", pending.previousSource);
    expect(controller.getSource()).toContain("  - Child");
  });

  it("preserves frontmatter and unknown keys", () => {
    const source =
      "---\naliases:\n  - Plan\nmindmap:\n  theme: paper\n  custom: keep\n---\n# Root\n- A\n";
    const { controller, document } = setup(source);
    const pending = controller.beginAdd("child", document.root.id)!;

    controller.commitAdd(pending.node.id, "New", pending.previousSource);
    expect(controller.getSource()).toContain("aliases:");
    expect(controller.getSource()).toContain("theme: paper");
    expect(controller.getSource()).toContain("custom: keep");
  });

  it("validates move targets", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];
    const a1 = a.children[0];
    const b = document.root.children[1];

    expect(controller.canMove(a.id, b.id)).toBe(true);
    expect(controller.canMove(a.id, a1.id)).toBe(false);
    expect(controller.canMove(document.root.id, b.id)).toBe(false);
    expect(controller.canMove(a.id, a.id)).toBe(false);
  });

  it("copies and pastes a subtree with new ids", () => {
    const { controller, document, onChange } = setup();
    const a = document.root.children[0];
    const b = document.root.children[1];
    const copied = controller.copySubtree(a.id)!;

    expect(controller.pasteSubtree(b.id, [copied])).toHaveLength(1);
    expect(controller.getSource()).toContain("- B\n  - A\n    - A1");
    expect(onChange).toHaveBeenCalledOnce();
    expect(controller.canUndo()).toBe(true);
    expect(controller.undo()).toBe(true);
    expect(controller.getSource()).toBe(BASE);
  });

  it("updates metadata and writes frontmatter", () => {
    const { controller, onChange } = setup();

    expect(controller.updateMeta({ theme: "nord" })).toBe(true);
    expect(controller.getSource()).toContain("theme: nord");
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("updates per-node styles and removes empty markers", () => {
    const { controller, document } = setup();
    const a = document.root.children[0];

    expect(controller.updateNodeStyle(a.id, { fill: "#aabbcc", bold: true })).toBe(true);
    expect(controller.getSource()).toContain('- A <!-- sm:{"fill":"#aabbcc","bold":true} -->');

    expect(controller.updateNodeStyle(a.id, { bold: undefined })).toBe(true);
    expect(controller.getSource()).toContain('- A <!-- sm:{"fill":"#aabbcc"} -->');

    expect(controller.updateNodeStyle(a.id, { fill: undefined })).toBe(true);
    expect(controller.getSource()).not.toContain("<!-- sm:");
    expect(a.style).toBeUndefined();

    expect(controller.undo()).toBe(true);
    expect(controller.getSource()).toContain("- A <!-- sm:");
  });

  it("places a root child on the requested side", () => {
    const { controller, document } = setup();
    const root = document.root;
    root.collapsedLeft = true;

    const left = controller.beginAdd("child", root.id, "left")!;
    expect(root.collapsedLeft).toBe(false);
    controller.commitAdd(left.node.id, "Left", left.previousSource);
    expect(left.node.side).toBe("left");
    expect(controller.getSource()).toContain('- Left <!-- sm:{"side":"left"} -->');

    const right = controller.beginAdd("child", root.id, "right")!;
    controller.commitAdd(right.node.id, "Right", right.previousSource);
    expect(right.node.side).toBe("right");
    expect(controller.getSource()).toContain('- Right <!-- sm:{"side":"right"} -->');
  });

  it("inherits the root-child side for a new sibling", () => {
    const source = '# Root\n- A <!-- sm:{"side":"left"} -->\n';
    const { controller, document } = setup(source);
    const a = document.root.children[0];

    const pending = controller.beginAdd("sibling", a.id)!;
    controller.commitAdd(pending.node.id, "B", pending.previousSource);

    expect(pending.node.side).toBe("left");
    expect(controller.getSource()).toContain('- B <!-- sm:{"side":"left"} -->');
  });

  it("does not record a side outside the mind-map layout", () => {
    const source = "---\nmindmap:\n  layout: tree-right\n---\n# Root\n- A\n";
    const { controller, document } = setup(source);

    const pending = controller.beginAdd("child", document.root.id, "left")!;
    controller.commitAdd(pending.node.id, "B", pending.previousSource);

    expect(pending.node.side).toBeUndefined();
    expect(controller.getSource()).not.toContain('"side"');
  });

  it("keeps node styles and sides when copying and pasting a subtree", () => {
    const source = '# Root\n- A <!-- sm:{"side":"right","fill":"#aabbcc"} -->\n  - A1\n- B\n';
    const { controller, document } = setup(source);
    const a = document.root.children[0];
    const b = document.root.children[1];

    const copied = controller.copySubtree(a.id)!;
    expect(copied.style).toEqual({ fill: "#aabbcc" });
    expect(copied.side).toBe("right");
    expect(controller.pasteSubtree(b.id, [copied])).toHaveLength(1);
    expect(controller.getSource()).toContain(
      '- B\n  - A <!-- sm:{"side":"right","fill":"#aabbcc"} -->',
    );
  });
});

describe("MapController summaries", () => {
  it("adds a summary after a contiguous sibling selection", () => {
    const { controller, document } = setup("# Root\n- A\n- B\n- C\n");
    const ids = document.root.children.slice(0, 2).map((item) => item.id);

    expect(controller.canSummarize(ids)).toBe(true);
    const summary = controller.addSummary(ids, "Summary")!;
    expect(controller.isSummary(summary.id)).toBe(true);
    expect(controller.getSource()).toContain('- Summary <!-- sm:{"summary":2} -->');
    expect(controller.getSource().indexOf("- Summary")).toBeGreaterThan(
      controller.getSource().indexOf("- B"),
    );
  });

  it("rejects non-contiguous siblings and the root", () => {
    const { controller, document } = setup("# Root\n- A\n- B\n- C\n");
    expect(
      controller.canSummarize([document.root.children[0].id, document.root.children[2].id]),
    ).toBe(false);
    expect(controller.canSummarize([document.root.id])).toBe(false);
  });
});
