import { describe, expect, it } from "vitest";
import { resolveDropPosition } from "./DragController";

const bounds = { top: 100, left: 200, width: 120, height: 30 };

describe("resolveDropPosition", () => {
  it("inserts before and after along the vertical axis", () => {
    expect(resolveDropPosition(bounds, 260, 104, "y")).toBe("before");
    expect(resolveDropPosition(bounds, 260, 126, "y")).toBe("after");
  });

  it("nests when the pointer is over the middle of a node", () => {
    expect(resolveDropPosition(bounds, 260, 115, "y")).toBe("child");
  });

  it("keeps the middle half of a node for nesting", () => {
    expect(resolveDropPosition(bounds, 260, 108, "y")).toBe("child");
    expect(resolveDropPosition(bounds, 260, 103, "y")).toBe("before");
  });

  it("uses the horizontal axis for org layouts", () => {
    expect(resolveDropPosition(bounds, 204, 115, "x")).toBe("before");
    expect(resolveDropPosition(bounds, 316, 115, "x")).toBe("after");
    expect(resolveDropPosition(bounds, 260, 115, "x")).toBe("child");
  });
});
