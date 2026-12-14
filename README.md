# Simple Mind

A Markdown-outline mind map editor for Obsidian.

[github.com/fickit/simple-mind](https://github.com/fickit/simple-mind)

> Status: 1.1.6

Simple Mind turns a plain `.mindmap` file into a polished, interactive map — and keeps it a plain
Markdown outline underneath. No account, no lock-in.

![Simple Mind map view in the Meadow theme](doc/images/map-light.png)

![The same map in dark mode](doc/images/map-dark.png)

## Why Simple Mind

- **Free, all of it.** Four layouts, nine themes.
- **Beautiful by default.** Nine hand-tuned themes, from a warm Natural Organic light mode to a
  moonlit-forest dark mode, and the map follows Obsidian's light/dark switch on its own.
- **Complete, not a toy.** Four layouts, inline editing, drag to reorganize, collapse, undo/redo,
  clipboard, per-node styling, inline images and note links, a custom theme editor, and per-file view
  state.
- **Fast and quiet.** No telemetry, and the plugin itself makes no requests. Redraws are frame-batched
  and off-screen nodes are culled, so maps with hundreds of nodes stay responsive. External images
  you embed are loaded by Obsidian's image renderer.
- **Your data stays yours.** A `.mindmap` file is Markdown plus a small frontmatter block; it opens
  in the source editor at any time and syncs like any other note.

## Features

### See it in action

![Adding two branches inline and committing with Enter](doc/images/edit.webp)

![Dragging a branch onto another node; the dashed target and insertion bar show where it lands](doc/images/drag.webp)

### Maps that fit the way you think

- Four layouts: mind map, tree to the right, tree to the left, and organization chart.
- Inline editing, drag to reorganize, copy and paste subtrees, undo and redo.
- Collapse a branch into a count bubble; add buttons follow the layout and remember which side a
  branch belongs to.
- Drag on empty canvas to box-select nodes; the box and the covered nodes highlight live
  (Ctrl/Cmd/Shift adds). Alt+drag pans the canvas; Ctrl/Cmd+A selects all; drag the root node to move
  the whole map. A single click selects the root; dragging a child onto the middle of any node nests
  it there, and dropping near a node's edge inserts it before or after that node. The hovered target
  shows a dashed outline and an insertion bar so the landing spot is always visible.
- Select several nodes to restyle them together; the style panel and text shortcuts apply to all of
  them. Resize any selected node from the dots at its bottom corners.
- Select a contiguous run of siblings and add a **summary**: it sits beside the group with a bracket,
  can be renamed and styled like any node, and is stored as a span in the source.
- Export the whole map as a **PNG** or **SVG** image, or a plain **Markdown** outline. Files are
  written next to the map, and existing files are never overwritten.
- Each file remembers its pan, zoom, and selected node.

![Exporting a map as SVG from the floating menu](doc/images/export.webp)

### Linked to your vault

- Put note links and image embeds straight into a label: `[[Note]]`, `[[Note|alias]]`,
  `![[photo.png]]`, or `![[photo.png|300]]`.
- Images render as thumbnails capped at 140 px high; add `|300` to set a width. A node made only of
  images drops its card and becomes the picture itself, with rounded corners. Click one to open it
  in a full-map lightbox.
- Note links open in a new tab, keep the map open, and show Obsidian's page preview on hover.
- Typing `[[` or `![[` while editing opens a fuzzy file search that inserts the link for you.

### Embeds that stay editable

![Writing ![[Name.mindmap]] in a note, then editing and fitting the embedded map](doc/images/embed.webp)

- Write `![[Name.mindmap]]` in any note and the map renders right there, fully editable: add, rename,
  drag, collapse, restyle — every change is saved back to the `.mindmap` file.
- The embed keeps only what it needs: a fit control and an open button in the top-right corner, and
  the file name tucked into the bottom-left with no bar behind it.
- Add `|320` to set the embed height; the default is 360 px.
- Works in both Reading view and Live Preview. Put the cursor on the link line to edit the raw
  `![[…]]` text; move it away and the map comes back.
- Editing the `.mindmap` in its own tab updates every open embed in place, keeping its pan and zoom.

### Styling without a design degree

- One style panel for the file's theme, layout, and connector shape, plus the selected node's shape,
  fill, border, and text styling (size, color, bold, italic, underline, alignment, line height).
- Nine built-in themes: Meadow, Obsidian Native, Paper, Graphite, Nord, Solarized, Forest, Ocean, and
  Sakura.
- A custom theme editor with a live preview, and theme import/export.
- A line node puts its label above the branch line itself: the line is the node body, shares the
  connector's color and width, and carries into its child branches.
- Font family, connector color, and connector thickness are global defaults in the settings tab.

![Switching the layout and a node shape from the style panel](doc/images/style.webp)

## Handwriting fonts

Simple Mind uses the fonts installed on your system. Nothing is bundled, so the font files stay
yours and the plugin stays small.

- **Kalam** — a handwritten Latin and numeric face from Google Fonts, free under the SIL Open Font
  License 1.1. Download it from [Google Fonts](https://fonts.google.com/specimen/Kalam), install it,
  then use the family name `Kalam`. It has no Chinese glyphs.
- **杨任东竹石体 (Yang Rendong Zhushi)** — a free-for-commercial-use handwritten Chinese family with
  seven weights. Get it from [猫啃网](https://www.maoken.com/freefonts/760.html) or the
  [free-font index](https://wordshub.github.io/free-font/font.html?YangRenDongZhuShiTi_Regular).
  After installation, use the family name shown in your system font list (usually `杨任东竹石体`).

Install the font in the operating system first (on Windows, right-click the TTF and choose
**Install**; on macOS, open it in Font Book), then set it under **Settings → Simple Mind → Default
font**. Restart Obsidian if a newly installed family does not appear. Both fonts are free to use, but
check their licenses before redistributing the files; the plugin does not ship them.

## Usage

1. **Create a map.** Click the ribbon icon or run the **New mind map** command. An existing Markdown
   outline also works — just rename it to `.mindmap`, or open any note as a map from the tab's
   three-dot menu.
2. **Type directly.** With a node selected:
   - **Space** appends to the current label.
   - **Any other character** replaces the label with what you typed.
   - **Clear the whole label** and commit to delete the node (the root keeps at least one character).
   - **Shift+Enter** inserts a line break at the caret; **Ctrl/Cmd+Enter** commits the edit without
     adding another node.
3. **Keys.**

   | Key | Action |
   | --- | --- |
   | `Tab` / `Enter` | Add a child / add a sibling |
   | `F2` or double-click | Edit the selected node |
   | `Shift+Enter` | Insert a line break while editing |
   | `Ctrl/Cmd+Enter` | Commit the edit without adding a node |
   | `Delete` / `Backspace` | Delete the selected node, except the root |
   | Arrow keys | Move the selection |
   | `Ctrl/Cmd+B`, `I`, `U` | Bold, italic, underline the selected node |
   | `Ctrl/Cmd+Shift+L/E/R` | Align the selected node left, center, right |
   | `Ctrl/Cmd+A` | Select all visible nodes |
   | Drag on empty canvas | Box-select nodes; Ctrl/Cmd/Shift adds |
   | Alt + drag | Pan the canvas |
   | Drag the root node | Move the whole map |
   | Drag a child node | Drop on the middle to nest; drop near an edge to insert before or after (hint shown) |
   | `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` | Undo / redo |
   | `Ctrl/Cmd+C`, `X`, `V` | Copy, cut, paste |

4. **Link notes and images.** While editing, type `[[` to search notes or `![[` to search images.
   Click a note link to open it in a new tab; click an image to enlarge it. External images also work
   with `![alt](https://…)`.
5. **Summarize a group.** Box-select a contiguous run of siblings, then click the summary icon in the
   floating menu or run **Add summary**. The summary sits beside the group with a bracket; rename it
   like any other node.
6. **Style it.** Open the style panel from the floating menu and pick a theme, layout, and connector
   shape for the file, or restyle the selected node.
7. **Export it.** Click the export icon in the floating menu, or run an **Export map as …** command,
   to save a PNG or SVG image, or a plain Markdown outline, next to the map. If a file already has
   that name, a number is appended instead of overwriting it.
8. **Edit the source.** The source button switches the same tab to Obsidian's Markdown editor, and
   back to the map when you are done.
9. **Embed a map.** Write `![[Welcome.mindmap]]` in any Markdown note to edit the map in place;
   add `|320` to set its height. Use the open button in the map's top-right toolbar to open that exact
   file in a new tab. Embeds work in Reading view and Live Preview alike.

## Installation

Install from **Settings → Community plugins → Browse → Simple Mind** once the plugin is listed.

Manual install: download `main.js`, `manifest.json`, and `styles.css` from the latest release, put
them in `<vault>/.obsidian/plugins/simple-mind/`, then enable Simple Mind in the community plugins
settings.

## File format

A map is a Markdown outline with a small frontmatter block; per-node styles live inline, so the file
stays readable and diffs stay small.

```markdown
---
mindmap:
  theme: meadow
  layout: mindmap
  connectorStyle: curve
---

# Product plan
- Discovery
  - Interviews
  - Survey
  - ![[field-notes.png|240]]
- Launch <!-- sm:{"shape":"pill","bold":true} -->
- [[Research notes]]
```

Summaries follow the siblings they cover and carry a span marker:

```markdown
- Interviews
- Survey
- Summary <!-- sm:{"summary":2} -->
```

## Feedback

Simple Mind is free and open source, and it grows through the maps people actually use. If it helps
you think, give the [repository](https://github.com/fickit/simple-mind) a star so more people can
find it.

Found a bug or have an idea? Open an [issue](https://github.com/fickit/simple-mind/issues) with your
Obsidian version, the steps to reproduce it, and a small `.mindmap` file or screenshot when possible.
Feature requests, map screenshots, and workflow stories are just as welcome.

## Compatibility

- Obsidian 1.13.0 or newer, desktop only.
- Light and dark follow Obsidian; every setting is stored in the vault's plugin data, never sent
  anywhere. The plugin makes no network requests. Note links and vault images stay local; external
  images you embed are loaded by Obsidian's image renderer.

## License

MIT.
