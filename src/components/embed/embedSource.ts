import {
  EMBED_DEFAULT_HEIGHT,
  EMBED_MAX_HEIGHT,
  EMBED_MIN_HEIGHT,
  FILE_EXTENSION,
} from "../../config/constants";

/**
 * Extracts a file target from an Obsidian embed attribute.
 *
 * @param raw Raw `src` or `alt` value, possibly with a subpath.
 */
export function embedTarget(raw: string): string {
  return raw.split("#", 1)[0].trim();
}

/**
 * Finds a mind map target in the attributes, links, or text Obsidian renders for an embed.
 *
 * Obsidian exposes the target differently per file type and per mode. A file registered as a
 * custom view exposes no `src` at all, and its rendered text also carries the native open label,
 * so the target is located anywhere in a value instead of matching the whole value.
 *
 * @param node Rendered embed element.
 */
export function embedNodeTarget(node: HTMLElement): string {
  const attributes = ["src", "data-src", "data-path", "data-href", "href", "alt", "title"];
  for (const name of attributes) {
    const hit = findTarget(node.getAttribute(name));
    if (hit) return hit;
  }
  for (const anchor of Array.from(node.querySelectorAll<HTMLElement>("a[href], a[data-href]"))) {
    const hit = findTarget(anchor.getAttribute("href") ?? anchor.getAttribute("data-href"));
    if (hit) return hit;
  }
  return findTarget(node.textContent);
}

/**
 * Extracts the first `.mindmap` target inside a raw value.
 *
 * @param raw Attribute value, link href, or rendered text.
 */
function findTarget(raw: string | null): string {
  if (!raw) return "";
  const suffix = `.${FILE_EXTENSION}`;
  const end = raw.toLowerCase().indexOf(suffix);
  if (end < 0) return "";
  let value = raw.slice(0, end + suffix.length);
  const boundary = Math.max(
    value.lastIndexOf("[["),
    value.lastIndexOf("|"),
    value.lastIndexOf("#"),
    value.lastIndexOf("\n"),
  );
  if (boundary >= 0) value = value.slice(boundary + (value.startsWith("[[", boundary) ? 2 : 1));
  return value
    .trim()
    .replace(/^["'(\s]+/, "")
    .replace(/["')\s]+$/, "");
}

/**
 * Parses an embed height override and clamps it to the allowed range.
 *
 * @param raw Raw `alt` value from the embed element.
 */
export function embedHeight(raw: string | null): number {
  if (!raw) return EMBED_DEFAULT_HEIGHT;
  const value = Number(raw.trim());
  if (!Number.isFinite(value) || value <= 0) return EMBED_DEFAULT_HEIGHT;
  return Math.min(EMBED_MAX_HEIGHT, Math.max(EMBED_MIN_HEIGHT, Math.round(value)));
}
