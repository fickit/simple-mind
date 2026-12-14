# Embed Module

## Core function

Turns an Obsidian `![[file.mindmap]]` embed into a fully editable mind map inside the note. Edits
save back to the same file, and the caption button opens that file in a dedicated map tab.

## Why it exists

Without this module Obsidian shows an unknown file card for `.mindmap` embeds. Readers cannot see
or edit the map without leaving the note. Mounting the real map component keeps the note useful as
a workspace while still offering a one-click path to the full view.

## Files

- `MapEmbed.ts` — a `MarkdownRenderChild` that owns the embed DOM, the `MapCanvas` instance, save
  callbacks, theme/settings refresh, and the open-view button.
- `embedSource.ts` — pure helpers for reading a target from Obsidian's embed DOM and parsing the
  optional height override.
- `embedSource.test.ts` — unit tests for those helpers.

Supporting pieces live outside the module by repository convention:

- `src/types/embed.ts` — host and option types.
- `src/api/obsidian/embedHost.ts` — link resolution, file IO, tab opening, and the resource and
  export hosts shared with the map view.
- `src/styles/embed.css` — frame, caption button, placeholder, and a narrowed sidebar.

## Call flow

1. `main.ts` registers a Markdown post processor that finds embed nodes targeting `.mindmap`.
   It retries once on the next tick to catch Obsidian's asynchronous embed filling.
2. The post processor resolves the target, creates `MapEmbed`, and hands it to `context.addChild()`
   so Obsidian manages its lifecycle.
3. `MapEmbed.onload()` builds the frame and calls `refresh()`, which mounts `MapCanvas` with the
   host callbacks and loads the source text.
4. Editing the map calls `onChange`, which writes the new source through `Vault.modify`.
5. The caption button calls `openMap()`, opening a new tab in `VIEW_TYPE_MAP`.
6. External file changes call `refresh()`; settings and light/dark changes call `refreshSettings()`
   and `refreshTheme()`. A save from the embed itself is skipped because its source already matches
   the canvas. Removing the rendered block unloads the child and destroys the canvas.
