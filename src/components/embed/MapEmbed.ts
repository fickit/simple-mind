import { MarkdownRenderChild, setIcon } from "obsidian";
import { metaFromSettings } from "../../config/defaults";
import { t } from "../../config/i18n";
import type { MapEmbedHost, MapEmbedOptions } from "../../types/embed";
import { parseSource } from "../map/engine/parser/parser";
import { MapRenderer } from "../map/engine/render/MapRenderer";
import { applyTheme } from "../map/themes/applyTheme";
import { applyMetaOverrides } from "../map/themes/overrides";
import { resolveTheme } from "../map/themes/presets";

/** Read-only map preview that opens the full map view when activated. */
export class MapEmbed extends MarkdownRenderChild {
  /** Vault path of the embedded mind map. */
  readonly path: string;

  private readonly height: number;
  private readonly host: MapEmbedHost;
  private readonly onUnload?: () => void;
  private renderer: MapRenderer | null = null;
  private previewEl: HTMLElement | null = null;
  private refreshToken = 0;
  private destroyed = false;

  /**
   * @param containerEl Element Obsidian rendered the embed into.
   * @param options Preview path, size, host services, and unload hook.
   */
  constructor(containerEl: HTMLElement, options: MapEmbedOptions) {
    super(containerEl);
    this.path = options.path;
    this.height = options.height;
    this.host = options.host;
    this.onUnload = options.onUnload;
  }

  /** Builds the shell, renders the preview, and wires activation. */
  async onload(): Promise<void> {
    this.buildShell();
    this.bindActivation();
    await this.refresh();
  }

  /** Releases the renderer when the rendered Markdown block is removed. */
  onunload(): void {
    this.destroyed = true;
    this.refreshToken += 1;
    this.disposeRenderer();
    this.onUnload?.();
  }

  /** Reads the current file content and redraws the preview. */
  async refresh(): Promise<void> {
    if (this.destroyed || !this.previewEl) return;
    const token = ++this.refreshToken;
    const source = await this.host.readText(this.path);
    if (this.destroyed || token !== this.refreshToken || !this.previewEl) return;

    this.disposeRenderer();
    this.previewEl.replaceChildren();

    if (source === null) {
      this.showPlaceholder(t("embed.missing", { name: fileNameOf(this.path) }));
      return;
    }

    const settings = this.host.getSettings();
    const result = parseSource(source, metaFromSettings(settings));
    if (!result.document || result.errors.length > 0) {
      const first = result.errors[0];
      this.showPlaceholder(
        first
          ? t("embed.parseError", { line: String(first.line) })
          : t("embed.missing", { name: fileNameOf(this.path) }),
      );
      return;
    }

    const document = result.document;
    const dark = this.containerEl.ownerDocument.body.classList.contains("theme-dark");
    const base = resolveTheme(document.meta.theme, settings.customThemes);
    const theme = applyMetaOverrides(base, document.meta, settings);
    applyTheme(this.previewEl, theme, dark);
    this.previewEl.setAttribute("role", "presentation");
    this.renderer = new MapRenderer(this.previewEl, theme, dark);
    this.renderer.render(document, { fit: true });
    this.previewEl.tabIndex = -1;
  }

  /** Creates the clickable frame, preview surface, and caption. */
  private buildShell(): void {
    const host = this.containerEl;
    host.addClass("simple-mind-embed");
    host.setAttribute("role", "button");
    host.setAttribute("tabindex", "0");
    host.setAttribute("aria-label", t("embed.openLabel", { name: fileNameOf(this.path) }));
    host.empty();

    this.previewEl = host.createDiv({ cls: "simple-mind-embed-preview" });
    this.previewEl.style.setProperty("--sm-embed-height", `${this.height}px`);

    const caption = host.createDiv({ cls: "simple-mind-embed-caption" });
    setIcon(caption.createSpan({ cls: "simple-mind-embed-icon" }), "network");
    caption.createSpan({ cls: "simple-mind-embed-name", text: fileNameOf(this.path) });
    caption.createSpan({ cls: "simple-mind-embed-hint", text: t("embed.open") });
  }

  /** Opens the map on click, Enter, or Space. */
  private bindActivation(): void {
    this.registerDomEvent(this.containerEl, "click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.host.openMap(this.path);
    });
    this.registerDomEvent(this.containerEl, "keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      this.host.openMap(this.path);
    });
  }

  /** Shows a message inside the preview surface. */
  private showPlaceholder(message: string): void {
    const placeholder = this.previewEl?.createDiv({ cls: "simple-mind-embed-placeholder" });
    if (!placeholder) return;
    setIcon(placeholder.createSpan(), "alert-circle");
    placeholder.createSpan({ text: message });
  }

  /** Destroys the current renderer without touching the shell. */
  private disposeRenderer(): void {
    this.renderer?.destroy();
    this.renderer = null;
  }
}

/** Returns the last path segment of a vault path. */
function fileNameOf(path: string): string {
  return path.split("/").at(-1) ?? path;
}
