import { EMBED_DEFAULT_HEIGHT, EMBED_MAX_HEIGHT, EMBED_MIN_HEIGHT } from "../../config/constants";

/**
 * Extracts a file target from an Obsidian embed attribute.
 *
 * @param raw Raw `src` or `alt` value, possibly with a subpath.
 */
export function embedTarget(raw: string): string {
  return raw.split("#", 1)[0].trim();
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
