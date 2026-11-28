# Export design

## Goals

- Export the whole map as a PNG image, an SVG image, or a plain Markdown outline.
- Files land next to the `.mindmap` file and never overwrite existing files.
- The export must look like the canvas: theme colors, node shapes, inline text styles, links,
  images, connectors, line nodes, summary brackets, and collapsed count bubbles.

## Approach and trade-offs

- **Snapshot the existing renderer instead of drawing a second renderer.** Nodes are cloned from
  the live DOM and each element receives its whitelisted computed styles. This keeps rich labels
  (bold/italic/code/links/images) exact without duplicating the inline Markdown pipeline.
- **SVG with `foreignObject`.** A dependency-free way to keep HTML labels inside a vector file and
  to rasterize them with Chromium. Trade-off: old SVG viewers that ignore `foreignObject` show an
  empty node layer, and web fonts that are not installed system-wide may fall back.
- **Rasterize from a `data:` URL, never a `blob:` URL.** Chromium taints the canvas when an SVG
  containing `foreignObject` is loaded from a blob URL, which blocks `toBlob`; the same SVG as a
  base64 data URL stays origin-clean (verified in headless Chrome, including nested data images).
- **No image/PDF libraries.** PNG comes from `<svg>` → `<img>` → canvas; PDF is left to Obsidian's
  built-in Markdown PDF export via the Markdown outline.
- **Full mount during export.** Viewport culling would hide off-screen nodes; the renderer is asked
  to mount everything and restore culling afterwards.

## Interfaces

- `ExportHost` (types/export.ts)
  - `resolveImage(source, name): Promise<string | null>` — data URL or null.
  - `save(extension, data): Promise<string>` — writes beside the map, returns the saved path.
- `buildSvgSnapshot(renderer, canvas, resolveImage?)` — `{ svg, width, height }`.
- `rasterizeSnapshot(snapshot)` — PNG bytes at 2× (capped at 8192 px per side).
- `outlineFromSource(source)` — strips frontmatter and `<!-- sm:{...} -->` markers.
- Renderer: `getLayoutBounds()`, `getNodesElement()`, `getEdgesElement()`, `mountAllForExport()`.

## Data and limits

- Padding: 48 px around the layout bounds.
- Whitelisted CSS properties only; interaction-only properties (outline, cursor, transitions,
  pointer events) are never copied so selection rings do not leak into images.
- Added buttons and resize handles are skipped; collapse buttons stay only when collapsed.
- Vault images are read with `vault.readBinary`; external images go through `requestUrl`; failures
  drop the image instead of breaking the bitmap.
- Saving uses the map basename and appends `2`, `3`, … when the name exists.

## Out of scope

- Partial exports (selected branch only).
- Transparent backgrounds and per-export scale options.
- Direct PDF generation.