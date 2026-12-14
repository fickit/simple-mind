import { describe, expect, it } from "vitest";
import { EMBED_DEFAULT_HEIGHT, EMBED_MAX_HEIGHT, EMBED_MIN_HEIGHT } from "../../config/constants";
import { embedHeight, embedTarget } from "./embedSource";

describe("embedTarget", () => {
  it("strips a heading subpath and surrounding whitespace", () => {
    expect(embedTarget("  Welcome.mindmap#Intro  ")).toBe("Welcome.mindmap");
  });

  it("keeps an empty target empty", () => {
    expect(embedTarget("")).toBe("");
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
