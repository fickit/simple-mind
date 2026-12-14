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
  └─ Obsidian renders an embed node (internal-embed / file-embed / data-embed)
       └─ plugin Markdown post processor, with a delayed second pass
            └─ MapEmbed (MarkdownRenderChild)
                 ├─ host.resolve → vault path
                 ├─ host.readText → source text
                 ├─ MapCanvas(source, host callbacks) → editable map UI
                 ├─ onChange → host.writeText → Vault.modify
                 └─ caption button → host.openMap → switchToMap in a new tab
```

### 4.1 Detecting embeds

`embedNodeTarget` reads `src`, `data-src`, `data-path`, `data-href`, `alt`, `title`, and finally the
node's text, so different Obsidian embed shapes are handled. Reading mode mounts through a Markdown
post processor with a delayed second pass; Live Preview is handled by a frame-batched DOM observer
over `.cm-editor`. Each matched node is replaced with a fresh wrapper, so a late fill cannot
overwrite the map and a second scan will not mount it twice.

### 4.2 Host adapter

`src/api/obsidian/embedHost.ts` is the only Obsidian-aware seam. It resolves links through
`metadataCache.getFirstLinkpathDest`, reads and writes through `Vault.read` / `Vault.modify`, opens
map and source tabs, and builds the same inline-resource and export hosts the map view uses.

### 4.3 Map component

`MapEmbed` mounts `MapCanvas`, the same component used by `MindMapView`, inside a fixed-height
surface. Caption holds only the file name and the open button; clicking nodes or canvas edits the
map. `onChange` writes the new source back to the file. `refresh()` skips rebuilding when the file
content already equals `MapCanvas.getSource()`, so a save caused by the embed itself does not
destroy the editor.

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
