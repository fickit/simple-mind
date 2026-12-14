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
 * Finds a mind map target in the different attributes Obsidian uses for embeds.
 *
 * @param node Rendered embed element.
 */
export function embedNodeTarget(node: HTMLElement): string {
  const values = [
    node.getAttribute("src"),
    node.getAttribute("data-src"),
    node.getAttribute("data-path"),
    node.getAttribute("data-href"),
    node.getAttribute("alt"),
    node.getAttribute("title"),
    node.textContent,
  ];
  for (const value of values) {
    if (!value) continue;
    const target = embedTarget(value);
    if (target.toLowerCase().endsWith(`.${FILE_EXTENSION}`)) return target;
  }
  return "";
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
