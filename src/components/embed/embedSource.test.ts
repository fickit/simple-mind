// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { EMBED_DEFAULT_HEIGHT, EMBED_MAX_HEIGHT, EMBED_MIN_HEIGHT } from "../../config/constants";
import { embedHeight, embedNodeTarget, embedTarget } from "./embedSource";

describe("embedTarget", () => {
  it("strips a heading subpath and surrounding whitespace", () => {
    expect(embedTarget("  Welcome.mindmap#Intro  ")).toBe("Welcome.mindmap");
  });

  it("keeps an empty target empty", () => {
    expect(embedTarget("")).toBe("");
  });
});

describe("embedNodeTarget", () => {
  it("reads the src attribute of a native embed", () => {
    const node = document.createElement("span");
    node.setAttribute("src", "Welcome.mindmap#Intro");
    expect(embedNodeTarget(node)).toBe("Welcome.mindmap");
  });

  it("falls back to data-src and visible text", () => {
    const node = document.createElement("div");
    node.setAttribute("data-src", "Tour.mindmap");
    expect(embedNodeTarget(node)).toBe("Tour.mindmap");

    const textNode = document.createElement("span");
    textNode.textContent = "Missing.mindmap";
    expect(embedNodeTarget(textNode)).toBe("Missing.mindmap");
  });

  it("finds the target inside rendered text that also carries the native label", () => {
    const node = document.createElement("div");
    node.textContent = "Simple Mind Tour.mindmapOpen mind map";
    expect(embedNodeTarget(node)).toBe("Simple Mind Tour.mindmap");
  });

  it("finds the target through a nested link", () => {
    const node = document.createElement("div");
    const link = document.createElement("a");
    link.setAttribute("href", "Tour.mindmap");
    node.appendChild(link);
    expect(embedNodeTarget(node)).toBe("Tour.mindmap");
  });

  it("stops at a wikilink boundary when the embed is unresolved", () => {
    const node = document.createElement("div");
    node.textContent = "![[Missing map.mindmap]]";
    expect(embedNodeTarget(node)).toBe("Missing map.mindmap");
  });

  it("ignores elements without a mind map target", () => {
    const node = document.createElement("span");
    node.setAttribute("src", "photo.png");
    expect(embedNodeTarget(node)).toBe("");
  });
});

describe("embedHeight", () => {
  it("uses the default when the override is missing or invalid", () => {
    expect(embedHeight(null)).toBe(EMBED_DEFAULT_HEIGHT);
    expect(embedHeight("tall")).toBe(EMBED_DEFAULT_HEIGHT);
    expect(embedHeight("0")).toBe(EMBED_DEFAULT_HEIGHT);
  });

  it("clamps an override into the allowed range", () => {
    expect(embedHeight("40")).toBe(EMBED_MIN_HEIGHT);
    expect(embedHeight("4000")).toBe(EMBED_MAX_HEIGHT);
    expect(embedHeight("320")).toBe(320);
  });
});
