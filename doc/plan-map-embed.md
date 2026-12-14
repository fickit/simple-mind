# Simple Mind — Map Embed Plan

- Status: In progress
- Version: 0.1
- Date: 2026-12-14
- Related: `doc/design-map-embed.md`, `doc/plan-simple-mind.md`

Legend: `√` done, `x` rejected, `-` not done.

## Branch and commit policy

- Work lands on a feature branch and is merged once the module is verified.
- One commit for this module; the message states only what was done.
- Check `git status` before committing and exclude test-vault state and build output.

## Tasks

1. `√` Write `doc/design-map-embed.md` and `doc/plan-map-embed.md`.
2. `√` Add embed constants to `src/config/constants.ts`.
3. `√` Define `MapEmbedHost` and `MapEmbedOptions` in `src/types/embed.ts`.
4. `√` Implement the Obsidian adapter in `src/api/obsidian/embedHost.ts`.
5. `√` Implement `MapEmbed` and its module README in `src/components/embed/`.
6. `√` Register the Markdown post processor and refresh hooks in `src/main.ts`.
7. `√` Add `src/styles/embed.css` and import it from `src/styles/index.css`.
8. `√` Add English and Chinese strings for captions and placeholders.
9. `√` Document the embed syntax in both root READMEs.
10. `√` Add a demo note to `test-vault` that embeds an existing map.
11. `√` Verify typecheck, lint, tests, and build; confirm the test-vault bundle is updated.
12. `√` Commit the module and merge it back to `main`.

## Verification notes

The native `tsc`, `biome`, and `esbuild` executables fail to start in this environment (silent exit
5 / service EPIPE). Equivalent JavaScript and WebAssembly builds of TypeScript 5.9, Biome 2.6, and
esbuild 0.28 were used for verification. The type check reports only the four pre-existing DOM
iteration errors in `DragController.ts` and `MapRenderer.ts`; no new errors come from this module.
Biome reports no lint or formatting differences in the new and modified files. Vitest passes all
224 tests. The WASM esbuild build writes `main.js` and `styles.css`, and both are copied into
`test-vault/.obsidian/plugins/simple-mind/`.

## Verification commands

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Manual checklist

- `![[Simple Mind Tour.mindmap]]` renders an editable map in both reading mode and Live Preview,
  instead of Obsidian's file card.
- `![[Simple Mind Tour.mindmap|320]]` renders a shorter map.
- Adding and renaming a node inside the embed saves the `.mindmap` file.
- The caption's Open mind map button opens the exact file in a new map tab.
- An external source edit refreshes every embed of that file; a self edit does not reset it.
- Switching Obsidian between light and dark updates embedded maps.
- A missing target renders a placeholder instead of a broken embed.
- Non-`.mindmap` embeds keep Obsidian's native behavior.
- Version 1.1.7 loads: Settings -> Community plugins shows 1.1.7, and the console logs
  `[Simple Mind] v1.1.7 loaded`. Obsidian only re-reads `main.js` when the plugin is disabled and
  enabled again, or when the app restarts; reopening a note or switching modes is not enough.
- An embedded map keeps its frame height even when Obsidian is still running an older `styles.css`,
  because the frame, surface, caption, and open button carry important inline layout.
