# Changelog

## 1.1.8 — 2026-12-14

- Clears the style and promise findings from the community review, with no change in behavior.
- Embedded maps in Live Preview are built with Obsidian's element helpers and sized from the
  stylesheet instead of inline styles.

## 1.1.7 — 2026-12-14

- Embed a map in any note with `![[Name.mindmap]]` and edit it right there; every change saves back
  to the `.mindmap` file.
- Embeds work in Reading view and in Live Preview, where the raw link comes back while the cursor
  sits on that line.
- The embed keeps a compact toolbar — fit and open — and puts the file name in the bottom-left
  corner with no bar behind it.
- `![[Name.mindmap|320]]` sets the embed height.
- Editing the map in its own tab updates every open embed in place, without resetting pan or zoom.
- Embeds restore themselves when you come back to a tab, or after Obsidian re-renders the note.
- The README gains an animated walkthrough from a new note to the full map view.

## 1.1.6 — 2026-11-30

- Summary brackets gain short end caps that point at the nodes they cover.
- Exporting a map at the vault root no longer shows a doubled slash in the saved path.
- The README now shows animated demos of editing, dragging, styling, and exporting.

## 1.1.5 — 2026-11-30

- Fix the community-review static-style finding in the node measurer by setting the temporary
  measurement styles through Obsidian's CSS helper.
- Type the export host callbacks as function properties so passing them around no longer raises the
  review's unbound-method warning.

## 1.1.4 — 2026-11-28

- Style changes and text-style shortcuts now apply to every selected node, not just the primary one.
- Selected nodes show corner handles for free width resizing; the width is saved per node.
- Drag any child onto another node to reorganize at any depth: the middle nests, the edges insert
  before or after. A dashed target outline and an insertion bar show where the node will land.
- Select a contiguous run of siblings and add a summary; it sits beside the group with a bracket,
  is stored as a span marker, and can be edited or restyled like any node.
- Export the whole map as a PNG or SVG image, or as a plain Markdown outline. Files are saved next
  to the map with a numbered suffix instead of overwriting existing files; images and collapsed
  count bubbles are included in the exported picture.

## 1.1.3 — 2026-11-28

- A single click selects the root node; dragging the root still pans the map.
- The README now invites users to star the repository and file issues with feedback.
- The README also introduces two free handwriting fonts, Kalam and 杨任东竹石体, with download and
  installation steps.

## 1.1.2 — 2026-11-28

- Read the platform modifier from Obsidian's Platform API instead of the browser navigator.
- Move the settings tab fully to declarative definitions, which removes the deprecated display renderer and the unsupported-API error. This raises the minimum Obsidian version to 1.13.0.

## 1.1.1 — 2026-11-28

- Move the drag ghost and editor chrome to CSS classes and Obsidian CSS helpers, clearing the community review error.
- Implement declarative settings so the tab appears in settings search on Obsidian 1.13+; the display renderer stays as the fallback for older versions.
- Attest the release assets with GitHub build provenance.
- Clear the remaining review warnings: unnecessary assertions, the last raw element creation, and the text-decoration CSS lint.
- Text styles on the selected node respond to Ctrl/Cmd+B/I/U, and alignment to Ctrl/Cmd+Shift+L/E/R; the sidebar tooltips show the shortcuts.
- Shift+Enter inserts a manual line break inside a node; Ctrl/Cmd+Enter commits the edit without adding a node. Line breaks are stored as `<br>` in the source.

## 1.1.0 — 2026-11-27

- Nodes can link to notes with Obsidian wikilinks: `[[Note]]`, `[[Note|alias]]`, and
  `[[Note#Heading]]`. Links open in a new tab and show Obsidian's page preview on hover.
- Nodes can show images inline with `![[photo.png]]`, `![[photo.png|300]]`, `![alt](https://…)`, and
  vault-relative Markdown images. Thumbnails are capped at 140 px high and open in a lightbox; a node
  made only of images becomes the picture itself with rounded corners.
- Typing `[[` or `![[` while editing opens a fuzzy file search that inserts the link; arrow keys move
  through the list and the mouse can highlight an entry.
- Drag on empty canvas to marquee-select nodes; the box and covered nodes highlight live
  (Ctrl/Cmd/Shift adds). Alt+drag pans the canvas, Ctrl/Cmd+A selects all, drag the root to move the
  whole map, and drag any node—including image nodes—onto the middle of another node to nest it or
  onto its edge to insert it before or after, at any depth.
- Open any Markdown note as a mind map from the tab's three-dot menu, and open a `.mindmap` in
  source mode the same way. The separate "open as mind map" ribbon icon is gone.
- Line nodes replace the old underline look: the label sits above a branch-colored rule that is the
  node body, uses the connector's color and width, and continues into child branches. Existing
  `underline` markers keep working.
- Nodes, links, and images no longer show redundant hover tooltips; only icon-only controls keep
  their labels. The selection outline on an image-only node follows the picture group instead of the
  old pill shape.
- Missing notes and images render as explicit placeholders instead of breaking the map.

## 1.0.4 — 2026-11-06

- The map fills the view edge to edge: Obsidian's view padding and view header are hidden and the
  rounded frame is gone, so the canvas meets the window frame on every side.

## 1.0.3 — 2026-11-03

- Typing on a selected node edits it: Space appends to the label, any other character replaces it,
  and clearing the label deletes the node.
- The README now focuses on features and usage instead of the development setup.

## 1.0.2 — 2026-11-03

Review helper clean-up.

- Elements are created through Obsidian's global DOM helpers (`createEl`, `createDiv`, `createSpan`,
  `createSvg`, `createFragment`) instead of `document.createElement`.
- The test runner installs a small jsdom shim for those helpers.

## 1.0.1 — 2026-11-03

Review warning clean-up.

- Renamed the chrome font tokens so the stylesheet no longer trips the unsupported-feature check.
- Replaced the deprecated `activeLeaf` lookups with `getActiveViewOfType`.
- Removed the deprecated slider tooltips.
- Destructive buttons keep Obsidian's warning style through the standard `mod-warning` class.

## 1.0.0 — 2026-11-03

First stable release.

### Map and editing

- `.mindmap` files open as an interactive map in the same tab and round-trip to Obsidian's native
  Markdown editor.
- Markdown-outline source: frontmatter holds the theme, layout, spacing, and connector shape, and
  per-node styles are stored inline as `<!-- sm:{...} -->` markers.
- Four layouts: mind map, tree to the right, tree to the left, and organization chart.
- Direct editing: add, rename, delete, collapse, drag to reorganize, copy and paste, and undo/redo.
- Collapse chevrons sit on the connector bundle, add buttons sit between the child lines, collapsed
  groups become count bubbles, and branch sides persist so left and right additions stay put.
- Curved connectors leave the parent in one sweep; orthogonal connectors branch after a short lead.
- Each file remembers its pan, zoom, and selection.

### Style and themes

- One scrolling style panel: theme, layout, and connector shape for the file; shape, fill, border
  color, border width, text color, font size, bold, italic, underline, alignment, and line height
  for the selected node.
- Nine built-in themes with automatic light/dark switching and a custom theme editor with a live
  preview, plus import and export.
- Font family, connector color, and connector thickness live in the plugin settings.
- Frameless icon rows, content-hugging controls, and pictograms for layouts, node shapes, and
  connectors; every control shows the theme's effective value.

### Interface

- A floating menu over the canvas with fit, style, and source actions.
- The style panel folds with an eased transition and the map frame is rounded against Obsidian's pane.
- English and Chinese interface.
- Frame-batched redraws and viewport culling keep large maps responsive.

### Fixes

- Settings use Obsidian's heading settings and no longer rely on `Plugin.settings`, so the plugin
  passes the community review.
- Static inline styles moved into stylesheets, the leaf detach was removed from `onunload`, and the
  unused `builtin-modules` dependency was dropped.
