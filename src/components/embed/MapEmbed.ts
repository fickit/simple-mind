import { MarkdownRenderChild, setIcon } from "obsidian";
import { t } from "../../config/i18n";
import type { MapEmbedHost, MapEmbedOptions } from "../../types/embed";
import { MapCanvas } from "../map/MapCanvas";

/** Interactive mind map embedded in a Markdown note. */
export class MapEmbed extends MarkdownRenderChild {
  /** Vault path of the embedded mind map. */
  readonly path: string;

  private readonly height: number;
  private readonly host: MapEmbedHost;
  private readonly onUnload?: () => void;
  private canvas: MapCanvas | null = null;
  private surfaceEl: HTMLElement | null = null;
  private refreshToken = 0;
  private destroyed = false;

  /**
   * @param containerEl Element Obsidian rendered the embed into.
   * @param options Map path, size, host services, and unload hook.
   */
  constructor(containerEl: HTMLElement, options: MapEmbedOptions) {
    super(containerEl);
    this.path = options.path;
    this.height = options.height;
    this.host = options.host;
    this.onUnload = options.onUnload;
  }

  /** Builds the frame, mounts the map, and wires the open-view button. */
  async onload(): Promise<void> {
    this.buildShell();
    await this.refresh();
  }

  /** Releases the map component when the rendered block is removed. */
  onunload(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.refreshToken += 1;
    this.disposeCanvas();
    this.onUnload?.();
  }

  /** Reads the file and mounts an editable map when the source changed. */
  async refresh(): Promise<void> {
    if (this.destroyed || !this.surfaceEl) return;
    const token = ++this.refreshToken;
    const source = await this.host.readText(this.path);
    if (this.destroyed || token !== this.refreshToken || !this.surfaceEl) return;
    if (source !== null && this.canvas && source === this.canvas.getSource()) return;

    this.disposeCanvas();
    this.surfaceEl.replaceChildren();

    if (source === null) {
      this.showPlaceholder(t("embed.missing", { name: fileNameOf(this.path) }));
      return;
    }

    try {
      this.canvas = new MapCanvas(this.surfaceEl, {
        onSource: () => this.host.openSource(this.path),
        onChange: (next) => void this.host.writeText(this.path, next),
        onNotice: (message) => this.host.notify(message),
        onOpenSettings: () => this.host.openSettings(),
        settings: this.host.getSettings(),
        inlineResources: this.host.inlineResources(this.path),
        exportHost: this.host.exportHost(this.path),
        isMac: this.host.isMac,
      });
      const mapRoot = this.surfaceEl.querySelector<HTMLElement>(".simple-mind-map");
      if (mapRoot) {
        setLayout(mapRoot, {
          position: "absolute",
          inset: "0",
          width: "100%",
          height: "100%",
          display: "flex",
          "flex-direction": "column",
        });
      }
      this.canvas.setSource(source);
      this.fitWhenSized();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.disposeCanvas();
      this.surfaceEl.replaceChildren();
      this.showPlaceholder(t("embed.failed", { reason }));
    }
  }

  /** Reapplies theme tokens after a light/dark change. */
  refreshTheme(): void {
    this.canvas?.refreshTheme();
  }

  /** Reapplies plugin defaults after a settings change. */
  refreshSettings(): void {
    this.canvas?.updateSettings(this.host.getSettings());
  }

  /** Creates the map surface and caption with an explicit open action. */
  private buildShell(): void {
    const host = this.containerEl;
    host.addClass("simple-mind-embed");
    host.empty();
    // Layout is inline and important: themes and a stale styles.css must not collapse the embed.
    setLayout(host, {
      display: "block",
      margin: "1em 0",
      border: "1px solid var(--smui-hairline,#e3d9c9)",
      "border-radius": "8px",
      overflow: "hidden",
      background: "var(--smui-paper,#faf6f1)",
      "box-sizing": "border-box",
      // Also pinned on the frame, so a collapsed surface cannot hide the whole embed.
      "min-height": `${this.height}px`,
    });

    this.surfaceEl = host.createDiv({ cls: "simple-mind-embed-surface" });
    setLayout(this.surfaceEl, {
      position: "relative",
      width: "100%",
      height: `${this.height}px`,
      "min-height": `${this.height}px`,
      overflow: "hidden",
      background: "var(--smui-paper,#faf6f1)",
    });

    const caption = host.createDiv({ cls: "simple-mind-embed-caption" });
    setLayout(caption, {
      display: "flex",
      "align-items": "center",
      gap: "6px",
      padding: "6px 10px",
      "border-top": "1px solid var(--smui-hairline,#e3d9c9)",
      color: "var(--smui-muted,#7a6f61)",
      "font-size": "12px",
      "line-height": "1.4",
    });
    setIcon(caption.createSpan({ cls: "simple-mind-embed-icon" }), "network");
    caption.createSpan({ cls: "simple-mind-embed-name", text: fileNameOf(this.path) });

    const open = caption.createEl("button", { cls: "simple-mind-embed-open" });
    setLayout(open, {
      display: "inline-flex",
      "align-items": "center",
      gap: "4px",
      "margin-left": "auto",
      padding: "3px 8px",
      border: "1px solid var(--smui-hairline,#e3d9c9)",
      "border-radius": "4px",
      "box-shadow": "none",
      background: "var(--smui-panel,#fffdf9)",
      color: "var(--smui-ink,#3b332c)",
      "font-size": "12px",
      "line-height": "1.4",
      cursor: "pointer",
    });
    open.setAttribute("aria-label", t("embed.openLabel", { name: fileNameOf(this.path) }));
    setIcon(open.createSpan(), "arrow-up-right");
    open.createSpan({ text: t("embed.open") });
    this.registerDomEvent(open, "click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.host.openMap(this.path);
    });
  }

  /** Shows a message inside the map surface. */
  private showPlaceholder(message: string): void {
    const placeholder = this.surfaceEl?.createDiv({ cls: "simple-mind-embed-placeholder" });
    if (!placeholder) return;
    setLayout(placeholder, {
      display: "flex",
      "align-items": "center",
      "justify-content": "center",
      gap: "8px",
      width: "100%",
      height: "100%",
      padding: "16px",
      color: "#b23c17",
      "font-size": "13px",
      "text-align": "center",
    });
    setIcon(placeholder.createSpan(), "alert-circle");
    placeholder.createSpan({ text: message });
  }

  /** Destroys the current map component without touching the shell. */
  private disposeCanvas(): void {
    this.canvas?.destroy();
    this.canvas = null;
  }

  /**
   * Fits the map once the surface has a real size.
   *
   * Live Preview can mount the embed before layout settles, so a single frame is not enough.
   */
  private fitWhenSized(): void {
    const surface = this.surfaceEl;
    if (!surface) return;
    const fit = (): void => {
      if (this.destroyed || !this.canvas) return;
      const rect = surface.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      this.canvas.fit();
      observer.disconnect();
    };
    const observer = new ResizeObserver(fit);
    observer.observe(surface);
    this.register(() => observer.disconnect());
    window.requestAnimationFrame(fit);
  }
}

/**
 * Writes layout declarations that page styles cannot override.
 *
 * @param element Element to style.
 * @param styles CSS property/value pairs, applied with `important` priority.
 */
function setLayout(element: HTMLElement, styles: Record<string, string>): void {
  for (const [name, value] of Object.entries(styles)) {
    element.style.setProperty(name, value, "important");
  }
}

/** Returns the last path segment of a vault path. */
function fileNameOf(path: string): string {
  return path.split("/").at(-1) ?? path;
}
