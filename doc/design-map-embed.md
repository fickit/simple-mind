# Simple Mind — Map Embed Design

- Status: Approved for implementation
- Version: 0.2
- Date: 2026-12-14
- Related: `doc/plan-map-embed.md`, `doc/design-simple-mind.md`

## 1. Goal

Let a Markdown note contain a working mind map, not a link card:

- Write `![[Welcome.mindmap]]` in any note to mount the full editable map inside the note.
- Nodes, connectors, toolbar, style panel, export, and keyboard shortcuts work in place.
- Edits are saved back to the same `.mindmap` file.
- The caption's **Open mind map** button opens that file in a dedicated map tab.
- `![[Welcome.mindmap|320]]` sets the embed height in pixels; the default is 360 px.

The `.mindmap` file stays the single source of truth; the embed is another view of it.

## 2. Scope

### In scope

- Markdown post-processing for reading mode and a DOM observer for Live Preview, both replacing
  Obsidian's native file-card DOM for `.mindmap` targets.
- Link resolution against the containing note, ignoring heading subpaths.
- A complete `MapCanvas` instance in the note: editing, dragging, collapse, style panel, export,
  inline links and images, and light/dark themes.
- Writing edits back through `Vault.modify`, without rebuilding the embed on its own save.
- Missing-file and unreadable-file placeholders; source errors stay in the map's own banner.
- Refresh on external file changes, settings changes, and theme changes.
- English and Chinese copy for the caption button and placeholders.

### Out of scope

- Embedding a map inside another map node label.
- Fenced code-block embeds with inline outline text; there is no file to open or save.
- PDF, audio, video, and note transclusion. Those keep Obsidian's native behavior.
- Persisting per-embed pan and zoom.

## 3. Syntax

| Source | Result |
| --- | --- |
| `![[Welcome.mindmap]]` | Editable map, 360 px tall. |
| `![[Welcome.mindmap\|320]]` | Editable map, 320 px tall. |
| `![[folder/Welcome.mindmap]]` | Same, resolved by vault path. |
| `![[Welcome]]` | Untouched; Obsidian decides what the target is. |

Height is clamped to 240–720 px by constants in `src/config/constants.ts`. Non-numeric values fall
back to the default.

## 4. Architecture

```
![[x.mindmap]] in a note
  ├─ Reading view
  │    └─ Markdown post processor + rAF watcher over .markdown-preview-view
  │         └─ MapEmbed (MarkdownRenderChild)
  │              ├─ host.resolve → vault path
  │              ├─ host.readText → source text
  │              ├─ MapCanvas(compact) → editable map UI
  │              ├─ onChange → host.writeText → Vault.modify
  │              └─ toolbar open action → host.openMap → switchToMap in a new tab
  └─ Live Preview
       └─ CodeMirror state field (Prec.highest) → MapEmbedWidget → MapEmbed
```

### 4.1 Detecting embeds

Reading view: `embedNodeTarget` locates the first `.mindmap` target inside `src`, `data-src`,
`data-path`, `data-href`, `href`, `alt`, `title`, or the node's text, so both Obsidian's file card and
its view-backed embed are matched. A post processor mounts immediately and a frame-batched watcher
re-scans `.markdown-preview-view` for nodes Obsidian fills later.

Live Preview is rendered through the editor instead of the DOM: a `StateField` provides the
decorations and `MapEmbedWidget` mounts the same `MapEmbed`. Two rules make that work — block
decorations are only accepted from state (never from a view plugin), and `Prec.highest` beats
Obsidian's own embed widget for the same range. The replacement is skipped while the selection
touches the link, so the raw `![[…]]` text stays editable.

CodeMirror's content DOM is never mutated: it syncs DOM changes back into the note, which would
rewrite `![[x]]` as its rendered text.

### 4.2 Host adapter

`src/api/obsidian/embedHost.ts` is the only Obsidian-aware seam. It resolves links through
`metadataCache.getFirstLinkpathDest`, reads and writes through `Vault.read` / `Vault.modify`, opens
map and source tabs, and builds the same inline-resource and export hosts the map view uses.

### 4.3 Map component

`MapEmbed` mounts `MapCanvas` in `compact` mode: only the fit control and an open action in the
top-right corner, no sidebar, no caption bar, and the file name floating in the bottom-left corner
with a transparent background. `onChange` writes the new source back to the file.

`refresh()` reuses the mounted canvas — `getViewState()` → `setSource()` → `setViewState()` — so an
external edit updates in place without rebuilding the UI or resetting pan and zoom. A save caused by
the embed itself is skipped because the source already matches.

Two lifecycle hazards are handled explicitly:

- Obsidian can unload the render child while leaving the shell element in the document. Shells carry
  `data-sm-path` / `data-sm-height`, and the watcher remounts any shell that has no mounted map.
- A background tab can be rendered while hidden, so the canvas is measured at zero size. A
  `ResizeObserver` plus `active-leaf-change` / `layout-change` re-checks each embed, remounting when
  the map is gone and re-fitting when the content sits outside the viewport.

### 4.4 Opening the full view

`SimpleMindPlugin.openMapFile(file)` creates a new tab and calls `switchToMap`, the same view switch
used by the file menu. This always lands in the map view, even if the file was last seen in source
mode. The map's own **source** toolbar button opens the Markdown source in a new tab.

## 5. Interaction and accessibility

- Editing inside the embed behaves exactly like the map view.
- The caption button has `aria-label`, is keyboard reachable, and activates with Enter or Space
  through native button behavior.
- A missing file renders an explicit placeholder; the caption button stays visible.

## 6. Errors and edge cases

- A target that resolves to a non-`.mindmap` file is left to Obsidian.
- A missing file, a directory, or a failed read renders "Mind map not found: {name}".
- Source errors are shown by `MapCanvas` in its own banner; editing is disabled by the canvas.
- A subpath such as `![[Welcome.mindmap#Section]]` is stripped before resolution.
- An unresolved image or note link keeps the renderer's existing placeholder behavior.
- Multiple embeds of the same map each own a canvas. An external edit refreshes all of them;
  a self-originated save refreshes none.
- Removing or re-rendering the note calls `onunload()` through `context.addChild()` and destroys
  each canvas.

## 7. i18n

New keys `embed.open`, `embed.openLabel`, `embed.missing`, and `embed.parseError` are provided in
English and Chinese. User-visible strings go through `t()`.

## 8. Testing and verification

- Pure helpers for target extraction and height parsing are unit-tested.
- Verification: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.
- Manual pass in `test-vault`: edit a node in the embed, confirm the file changes, click the
  caption button to open the map tab, switch theme, reload the note, and check a missing target.
- The build script copies `main.js`, `manifest.json`, and `styles.css` into the test vault; the
  vault itself stays untracked.
