const FRONTMATTER = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n/;
const NODE_MARKER = /\s*<!--\s*sm:\{[\s\S]*?\}\s*-->\s*$/;

/**
 * Converts a `.mindmap` source into a plain Markdown outline.
 *
 * @param source Full file contents.
 * @returns The outline without frontmatter or inline node markers.
 */
export function outlineFromSource(source: string): string {
  const body = source.replace(FRONTMATTER, "");
  const lines = body.split(/\r\n?/).map((line) => line.replace(NODE_MARKER, "").trimEnd());
  return `${lines.join("\n").trim()}\n`;
}
