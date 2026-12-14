# Embed Module

## Core function

Turns an Obsidian `![[file.mindmap]]` embed into a fully editable mind map inside the note. Edits
save back to the same file, the map keeps only a compact toolbar, and its open button switches to a
dedicated map tab.

## Why it exists

Without this module Obsidian shows an unknown file card for `.mindmap` embeds. Readers cannot see
or edit the map without leaving the note. Mounting the real map component keeps the note useful as
a workspace while still offering a one-click path to the full view.

## Files

- `MapEmbed.ts` — a `MarkdownRenderChild` that owns the embed DOM, the `MapCanvas` instance, save
  callbacks, theme/settings refresh, the bottom-left file label, and the open-view action.
- `embedExtension.ts` — the CodeMirror 6 extension that renders embeds in Live Preview.
- `embedSource.ts` — pure helpers for reading a target from Obsidian's embed DOM and parsing the
  optional height override.
- `embedSource.test.ts` — unit tests for those helpers.

Supporting pieces live outside the module by repository convention:

- `src/types/embed.ts` — host and option types.
- `src/api/obsidian/embedHost.ts` — link resolution, file IO, tab opening, and the resource and
  export hosts shared with the map view.
- `src/styles/embed.css` — frame, floating file name, and placeholder.

## Call flow

Reading view:

1. `main.ts` registers a Markdown post processor that finds embed nodes targeting `.mindmap`.
2. The post processor resolves the target, creates `MapEmbed`, and hands it to `context.addChild()`
   so Obsidian manages its lifecycle. A watcher re-scans `.markdown-preview-view` for nodes that
   Obsidian fills later.

Live Preview:

3. `createEmbedExtension()` registers a `ViewPlugin` that replaces `![[...mindmap...]]` ranges with
   a `WidgetType` mounting the same `MapEmbed`. The replacement is skipped while the selection
   touches the link, so the raw text stays editable. It never mutates CodeMirror's DOM, because
   CodeMirror syncs such changes back into the note.

Shared:

4. `MapEmbed.onload()` builds the frame and calls `refresh()`, which mounts `MapCanvas` in compact
   mode (fit plus open only, no sidebar) and loads the source text.
5. Editing the map calls `onChange`, which writes the new source through `Vault.modify`.
6. The open action calls `openMap()`, opening a new tab in `VIEW_TYPE_MAP`.
7. External file changes call `refresh()`; settings and light/dark changes call `refreshSettings()`
   and `refreshTheme()`. A save from the embed itself is skipped because its source already matches
   the canvas. Removing the rendered block unloads the child and destroys the canvas.
