import { type EditorState, type Extension, Prec, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import { FILE_EXTENSION } from "../../config/constants";
import type { MapEmbedHost } from "../../types/embed";
import { MapEmbed } from "./MapEmbed";
import { embedHeight } from "./embedSource";

/** Matches an embedded map link, with an optional `|height` override. */
const EMBED_PATTERN = new RegExp(
  `!\\[\\[([^\\[\\]|#]+?\\.${FILE_EXTENSION})(?:\\|([^\\[\\]]*))?\\]\\]`,
  "gi",
);

/** Tracks live embedded maps so external edits can refresh them. */
export interface EmbedRegistry {
  add(embed: MapEmbed): unknown;
  delete(embed: MapEmbed): unknown;
}

/** Live map mounted in place of an embed link inside the editor. */
class MapEmbedWidget extends WidgetType {
  private readonly path: string;
  private readonly height: number;
  private readonly host: MapEmbedHost;
  private readonly registry: EmbedRegistry;
  private embed: MapEmbed | null = null;

  /**
   * @param path Vault path of the embedded map.
   * @param height Requested preview height in pixels.
   * @param host Services the embedded map needs.
   * @param registry Collection that receives the mounted embed.
   */
  constructor(path: string, height: number, host: MapEmbedHost, registry: EmbedRegistry) {
    super();
    this.path = path;
    this.height = height;
    this.host = host;
    this.registry = registry;
  }

  /** Reuses the mounted map when the link did not change. */
  eq(other: WidgetType): boolean {
    return (
      other instanceof MapEmbedWidget &&
      other.path === this.path &&
      other.height === this.height
    );
  }

  /** Builds the container and mounts the map into it. */
  toDOM(): HTMLElement {
    const el = document.createElement("div");
    el.className = "simple-mind-embed-inline";
    el.style.setProperty("display", "block");
    el.style.setProperty("width", "100%");
    const embed = new MapEmbed(el, {
      path: this.path,
      height: this.height,
      host: this.host,
      onUnload: () => this.registry.delete(embed),
    });
    this.embed = embed;
    this.registry.add(embed);
    void embed.onload();
    return el;
  }

  /** Keeps editor key handling away from the embedded map. */
  ignoreEvent(): boolean {
    return true;
  }

  /** Releases the map when the editor drops the widget. */
  destroy(): void {
    this.embed?.onunload();
    this.embed = null;
  }
}

/**
 * Builds the decorations for one editor state.
 *
 * @param state Editor state to decorate.
 * @param sourcePath Note that contains the embeds, used to resolve links.
 * @param host Services the embedded maps need.
 */
function buildDecorations(
  state: EditorState,
  sourcePath: string,
  host: MapEmbedHost,
  registry: EmbedRegistry,
): DecorationSet {
  const ranges: { from: number; to: number; deco: Decoration }[] = [];
  const text = state.doc.toString();
  EMBED_PATTERN.lastIndex = 0;
  let match = EMBED_PATTERN.exec(text);
  while (match) {
    const start = match.index;
    const end = start + match[0].length;
    // Editing the link shows its source, matching Obsidian's own embed behavior.
    const edited = state.selection.ranges.some((item) => item.from <= end && item.to >= start);
    const path = edited ? null : host.resolve(match[1], sourcePath);
    if (path) {
      const line = state.doc.lineAt(start);
      ranges.push({
        from: start,
        to: end,
        deco: Decoration.replace({
          widget: new MapEmbedWidget(path, embedHeight(match[2] ?? null), host, registry),
          // A link that owns its whole line becomes a block, the way Obsidian embeds it.
          block: line.from === start && line.to === end,
        }),
      });
    }
    match = EMBED_PATTERN.exec(text);
  }
  return Decoration.set(
    ranges.map((range) => range.deco.range(range.from, range.to)),
    true,
  );
}

/**
 * Creates the editor extension that renders embedded maps in Live Preview.
 *
 * The decorations come from a state field because CodeMirror only accepts block decorations
 * from state, and a failed build must never take the editor down with it.
 *
 * @param host Services the embedded maps need.
 * @param sourcePath Reads the note path that owns the editor.
 * @param registry Collection that receives mounted embeds, so file edits refresh them.
 */
export function createEmbedExtension(
  host: MapEmbedHost,
  sourcePath: () => string,
  registry: EmbedRegistry,
): Extension {
  const build = (state: EditorState): DecorationSet => {
    try {
      return buildDecorations(state, sourcePath(), host, registry);
    } catch (error) {
      console.error("Simple Mind: could not render embedded maps.", error);
      return Decoration.none;
    }
  };

  const field = StateField.define<DecorationSet>({
    create: (state) => build(state),
    update: (value, tr) => (tr.docChanged || tr.selection ? build(tr.state) : value),
    provide: (self) => EditorView.decorations.from(self),
  });
  // Must win over Obsidian's own embed widget for the same range.
  return Prec.highest(field);
}
