# Simple Mind — Map Embed Design

- Status: Approved for implementation
- Version: 0.1
- Date: 2026-12-14
- Related: `doc/plan-map-embed.md`, `doc/design-simple-mind.md`

## 1. Goal

Let a Markdown note show a mind map inline, and let the reader jump from that preview into the
full interactive map view of the same file:

- Write `![[Welcome.mindmap]]` in any note to render a read-only preview of that map.
- Click the preview, or focus it and press Enter/Space, to open the map in a new tab.
- `![[Welcome.mindmap|320]]` sets the preview height in pixels; the default is 260 px.

The `.mindmap` file stays the single source of truth. The embed does not duplicate map content and
does not offer editing; all editing happens in the map view.

## 2. Scope

### In scope

- Markdown post-processing of Obsidian `internal-embed` nodes whose target is a `.mindmap` file.
- Link resolution against the note that contains the embed, including targets with a heading
  subpath (the subpath is ignored, since maps have no heading anchors).
- A read-only preview that uses the map's own frontmatter theme, layout, connector style, and
  per-node styles.
- Missing-file, unreadable-file, and parse-error placeholders.
- Live refresh when the embedded file changes, when plugin settings change, or when Obsidian
  switches between light and dark mode.
- English and Chinese copy for the caption, placeholder, and accessible label.

### Out of scope

- Embedding a map into another `.mindmap` node. Existing `![[file.mindmap]]` text inside a node
  label keeps its current rendering as text.
- Inline editing, node selection, pan/zoom, export, or style controls inside the embed.
- Fenced code-block embeds with inline outline text; there is no file to open in that case.
- PDF, audio, video, and note transclusion. Those keep Obsidian's native behavior.
- Persisting the preview's scroll or zoom state.

## 3. Syntax

| Source | Result |
| --- | --- |
| `![[Welcome.mindmap]]` | Read-only preview, 260 px tall. |
| `![[Welcome.mindmap\|320]]` | Read-only preview, 320 px tall. |
| `![[folder/Welcome.mindmap]]` | Same, resolved by vault path. |
| `![[Welcome]]` | Untouched; Obsidian decides what the target is. |

Preview height is clamped to 160–720 px by constants in `src/config/constants.ts`. Values that are
not numbers fall back to the default height.

## 4. Architecture

```
![[x.mindmap]] in a note
  └─ Obsidian renders <span class="internal-embed" src="x.mindmap">
       └─ plugin Markdown post processor
            └─ MapEmbed (MarkdownRenderChild)
                 ├─ host.resolve(src, sourcePath) → vault path
                 ├─ host.readText(path) → source text
                 ├─ parseSource + theme resolution → MapRenderer
                 └─ click / Enter → host.openMap(path) → switchToMap in a new tab
```

### 4.1 Link resolution

`src/api/obsidian/embedHost.ts` is the only Obsidian-aware seam. It resolves a link target with
`metadataCache.getFirstLinkpathDest(target, sourcePath)`, so a bare file name finds the right file
in the vault and an explicit path still works. Targets without the `.mindmap` extension are ignored
by the post processor before resolution.

### 4.2 Preview rendering

`MapEmbed` owns a `MapRenderer` mounted in a fixed-height element. It applies the map's own theme
with `applyTheme`, `applyMetaOverrides`, `resolveTheme`, `metaFromSettings`, and the current
light/dark state, then renders the parsed document with `fit: true`. Because it reuses the live
renderer, the preview shows the same nodes, connectors, styles, and text as the map view.

The preview is inert: CSS sets `pointer-events: none` on the renderer canvas, and the host element
is a keyboard-focusable button. A caption under the canvas shows the file name and an "open map"
hint. Interactions on the preview never reach node links, images, or controls.

### 4.3 Lifecycle and refresh

`ctx.addChild()` binds each preview's lifecycle to the rendered Markdown block, so removing or
re-rendering the note calls `MapEmbed.onunload()` and destroys the renderer. The plugin keeps a set
of live previews and refreshes them when:

- the embedded `.mindmap` file is modified or renamed;
- plugin settings change (defaults and custom themes);
- Obsidian emits `css-change`, or the body's `theme-dark` class changes.

Rename is handled by refreshing previews whose path no longer resolves; the placeholder stays
visible until the link is corrected.

### 4.4 Opening the map

`SimpleMindPlugin.openMapFile(file)` creates a new tab and calls `switchToMap`, the same view
switch used by the file menu. Opening from an embed therefore always lands in the map view, even
if the file was last seen in source mode.

## 5. Interaction and accessibility

- Click anywhere on the preview or its caption opens the map in a new tab; the note stays open.
- The host element has `role="button"`, `tabindex="0"`, and an `aria-label` naming the map.
- Enter and Space activate it. Space is prevented from scrolling the note.
- A missing or invalid file renders an explicit placeholder instead of a blank box; the caption
  stays visible so the reader knows which map was requested.

## 6. Errors and edge cases

- A target that resolves to a non-`.mindmap` file is left to Obsidian.
- A missing file, a directory, or a failed read renders "Mind map not found: {name}".
- Source errors render "Cannot preview this mind map: line {line}". Editing is never offered.
- A subpath such as `![[Welcome.mindmap#Section]]` is stripped before resolution.
- An unresolved image or note link inside a node keeps the renderer's existing placeholder
  behavior; it never bubbles a click into the note.
- Multiple embeds of the same map each own an independent renderer and are refreshed together.

## 7. i18n

New keys `embed.open`, `embed.openLabel`, `embed.missing`, and `embed.parseError` are added to both
dictionaries. All user-visible strings go through `t()`.

## 8. Testing and verification

- Pure helpers (target extraction, height parsing) are unit-tested where practical; the
  Obsidian adapter stays thin.
- Verification: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.
- Manual pass in `test-vault`: add a demo note, check light/dark, click to open the map, edit the
  map source and confirm the preview refreshes, then check a missing target.
- The build script copies `main.js`, `manifest.json`, and `styles.css` into the test vault
  automatically; the vault itself stays untracked.
