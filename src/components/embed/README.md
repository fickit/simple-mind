# Embed Module

## Core function

Turns an Obsidian `![[file.mindmap]]` embed into a read-only preview of the map. Activating the
preview (click, Enter, or Space) opens that exact file in the full mind map view.

## Why it exists

Without this module Obsidian treats `.mindmap` as an unknown file type and a note can only link to
a map, never show it. Readers have to leave the note to know what the map contains. The preview
keeps the note readable while still giving a one-step path back to the editor.

## Files

- `MapEmbed.ts` — a `MarkdownRenderChild` that owns the preview DOM, the `MapRenderer` instance,
  activation handling, and refresh from the current file source.

Supporting pieces live outside the module by repository convention:

- `src/types/embed.ts` — host and option types.
- `src/api/obsidian/embedHost.ts` — Obsidian link resolution, file reads, and map opening.
- `src/styles/embed.css` — preview frame, caption, placeholder, and inert canvas rules.

## Call flow

1. `main.ts` registers a Markdown post processor and finds `.internal-embed` nodes targeting
   `.mindmap` files.
2. The post processor resolves the target, creates `MapEmbed`, and hands it to
   `context.addChild()` so Obsidian manages its lifecycle.
3. `MapEmbed.onload()` builds the shell, binds click and keyboard activation, and calls `refresh()`.
4. `refresh()` reads the file, parses it with the same defaults as the map view, applies the
   file's theme, and renders it through the shared `MapRenderer`.
5. Activation calls the host's `openMap()`, which opens a new tab in `VIEW_TYPE_MAP`.
6. File edits, settings changes, and light/dark switches call `refresh()` again. Removing the
   rendered block unloads the child and destroys the renderer.
