import { RangeSetBuilder, type Extension, Prec } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { FILE_EXTENSION } from "../../config/constants";
import type { MapEmbedHost } from "../../types/embed";
import { MapEmbed } from "./MapEmbed";
import { embedHeight } from "./embedSource";

/** Matches an embedded map link, with an optional `|height` override. */
const EMBED_PATTERN = new RegExp(
  `!\\[\\[([^\\[\\]|#]+?\\.${FILE_EXTENSION})(?:\\|([^\\[\\]]*))?\\]\\]`,
  "gi",
);

/** Live map mounted in place of an embed link inside the editor. */
class MapEmbedWidget extends WidgetType {
  private readonly path: string;
  private readonly height: number;
  private readonly host: MapEmbedHost;
  private embed: MapEmbed | null = null;

  /**
   * @param path Vault path of the embedded map.
   * @param height Requested preview height in pixels.
   * @param host Services the embedded map needs.
   */
  constructor(path: string, height: number, host: MapEmbedHost) {
    super();
    this.path = path;
    this.height = height;
    this.host = host;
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
    this.embed = new MapEmbed(el, {
      path: this.path,
      height: this.height,
      host: this.host,
    });
    void this.embed.onload();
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
 * @param view Editor to decorate.
 * @param sourcePath Note that contains the embeds, used to resolve links.
 * @param host Services the embedded maps need.
 */
function buildDecorations(
  view: EditorView,
  sourcePath: string,
  host: MapEmbedHost,
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const selection = view.state.selection;
  for (const range of view.visibleRanges) {
    const text = view.state.sliceDoc(range.from, range.to);
    EMBED_PATTERN.lastIndex = 0;
    let match = EMBED_PATTERN.exec(text);
    while (match) {
      const start = range.from + match.index;
      const end = start + match[0].length;
      // Editing the link shows its source, matching Obsidian's own embed behavior.
      const edited = selection.ranges.some((item) => item.from <= end && item.to >= start);
      const path = edited ? null : host.resolve(match[1], sourcePath);
      if (path) {
        // A link that owns its whole line is replaced as a block, the way Obsidian embeds it.
        const line = view.state.doc.lineAt(start);
        builder.add(
          start,
          end,
          Decoration.replace({
            widget: new MapEmbedWidget(path, embedHeight(match[2] ?? null), host),
            block: line.from === start && line.to === end,
          }),
        );
      }
      match = EMBED_PATTERN.exec(text);
    }
  }
  return builder.finish();
}

/**
 * Creates the editor extension that renders embedded maps in Live Preview.
 *
 * @param host Services the embedded maps need.
 * @param sourcePath Reads the note path that owns the editor.
 */
export function createEmbedExtension(
  host: MapEmbedHost,
  sourcePath: () => string,
): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, sourcePath(), host);
      }

      update(update: ViewUpdate): void {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = buildDecorations(update.view, sourcePath(), host);
        }
      }
    },
    { decorations: (instance) => instance.decorations },
  );
  // Must win over Obsidian's own embed widget for the same range.
  return Prec.highest(plugin);
}
