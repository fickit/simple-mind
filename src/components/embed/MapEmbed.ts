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
        for (const [name, value] of Object.entries({
          position: "absolute",
          inset: "0",
          width: "100%",
          height: "100%",
          display: "flex",
          "flex-direction": "column",
        })) {
          mapRoot.style.setProperty(name, value);
        }
      }
      this.canvas.setSource(source);
      window.requestAnimationFrame(() => {
        if (!this.destroyed) this.canvas?.fit();
      });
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
    // Inline layout keeps the embed working even if Obsidian has not reloaded styles.css.
    host.style.cssText =
      "display:block;margin:1em 0;border:1px solid var(--smui-hairline,#e3d9c9);" +
      "border-radius:8px;overflow:hidden;background:var(--smui-paper,#faf6f1)";

    this.surfaceEl = host.createDiv({ cls: "simple-mind-embed-surface" });
    this.surfaceEl.style.cssText =
      `position:relative;height:${this.height}px;min-height:240px;overflow:hidden;` +
      `background:var(--smui-paper,#faf6f1)`;
    this.surfaceEl.style.setProperty("--sm-embed-height", `${this.height}px`);

    const caption = host.createDiv({ cls: "simple-mind-embed-caption" });
    caption.style.cssText =
      "display:flex;align-items:center;gap:6px;padding:6px 10px;" +
      "border-top:1px solid var(--smui-hairline,#e3d9c9);" +
      "color:var(--smui-muted,#7a6f61);font-size:12px;line-height:1.4";
    setIcon(caption.createSpan({ cls: "simple-mind-embed-icon" }), "network");
    caption.createSpan({ cls: "simple-mind-embed-name", text: fileNameOf(this.path) });

    const open = caption.createEl("button", { cls: "simple-mind-embed-open" });
    open.style.cssText =
      "box-shadow:none;display:inline-flex;align-items:center;gap:4px;margin-left:auto;" +
      "padding:3px 8px;border:1px solid var(--smui-hairline,#e3d9c9);border-radius:4px;" +
      "background:var(--smui-panel,#fffdf9);color:var(--smui-ink,#3b332c);" +
      "font-size:12px;cursor:pointer";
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
    placeholder.style.cssText =
      "display:flex;align-items:center;justify-content:center;gap:8px;height:100%;" +
      "padding:16px;color:#b23c17;font-size:13px;text-align:center";
    setIcon(placeholder.createSpan(), "alert-circle");
    placeholder.createSpan({ text: message });
  }

  /** Destroys the current map component without touching the shell. */
  private disposeCanvas(): void {
    this.canvas?.destroy();
    this.canvas = null;
  }
}

/** Returns the last path segment of a vault path. */
function fileNameOf(path: string): string {
  return path.split("/").at(-1) ?? path;
}
