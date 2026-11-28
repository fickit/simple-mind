import { describe, expect, it } from "vitest";
import { outlineFromSource } from "./outline";

describe("outlineFromSource", () => {
  it("drops frontmatter and node markers", () => {
    const source = [
      "---",
      "mindmap: true",
      "layout: org",
      "---",
      "# Root",
      '- Child <!-- sm:{"fill":"#fff","summary":2} -->',
      "",
    ].join("\n");

    expect(outlineFromSource(source)).toBe("# Root\n- Child\n");
  });

  it("keeps line-break tags and normalizes line endings", () => {
    const source =
      '---\r\nmindmap: true\r\n---\r\n# Root\r\n- A<br>B <!-- sm:{"bold":true} -->\r\n';

    expect(outlineFromSource(source)).toBe("# Root\n- A<br>B\n");
  });

  it("works without frontmatter and trims trailing blank lines", () => {
    expect(outlineFromSource("# Root\n- A\n\n\n")).toBe("# Root\n- A\n");
  });

  it("removes a byte order mark before the frontmatter", () => {
    const source = "\uFEFF---\nmindmap: true\n---\n# Root\n";

    expect(outlineFromSource(source)).toBe("# Root\n");
  });
});
