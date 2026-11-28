# Export

## Purpose

Turns the whole map into a PNG image, an SVG image, or a plain Markdown outline, saved next to the
`.mindmap` file.

## Why it exists

A `.mindmap` source carries plugin-only frontmatter and `<!-- sm:{...} -->` markers, so sharing it
directly leaks implementation details. Image exports also need the real rendering result — theme
colors, node shapes, inline styles, connectors, and summary brackets — which a second renderer
would struggle to reproduce. This module snapshots what the renderer already drew.

## Files

- `outline.ts`: converts source text into a clean Markdown outline.
- `snapshot.ts`: builds a self-contained SVG scene and rasterizes it to PNG.

## Flow

1. `MapCanvas.exportMap(format)` picks the path:
   - `markdown` → `outlineFromSource(controller.getSource())`;
   - `svg` / `png` → `buildSvgSnapshot(renderer, canvas, resolveImage)`.
2. `buildSvgSnapshot` asks the renderer to mount every node, ignoring viewport culling, then clones
   the node layer:
   - each element receives a whitelisted set of computed styles, so wrapping, shapes, links, code,
     and images keep their look;
   - selection rings, add buttons, and resize handles are dropped; collapsed count bubbles stay;
   - edges, line nodes, and summary brackets are reused from the renderer SVG.
3. Inline images are replaced with data URLs through the host `resolveImage`; unreadable images are
   removed so they cannot break the bitmap.
4. The SVG is assembled from a background rect, the translated edge group, and a `foreignObject`
   holding the node layer, with 48 px padding.
5. PNG runs the SVG through `Image` → canvas at 2× (capped at 8192 px per side) → PNG bytes.
6. `ExportHost.save` writes beside the map, appending a number instead of overwriting.

## Limits

- `foreignObject` keeps labels exact in browsers and Obsidian; old vector viewers that ignore it
  show an empty node layer.
- Fonts must be available to the system; page-loaded web fonts can fall back in exported images.
- External images are downloaded through `requestUrl`; failures drop the image.
