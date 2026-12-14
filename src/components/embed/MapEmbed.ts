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
  private sizeObserver: ResizeObserver | null = null;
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
    this.observeSurface();
    await this.refresh();
  }

  /** Releases the map component when the rendered block is removed. */
  onunload(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.refreshToken += 1;
    this.sizeObserver?.disconnect();
    this.sizeObserver = null;
    this.disposeCanvas();
    this.onUnload?.();
  }

  /** Reads the file and mounts an editable map when the source changed. */
  async refresh(): Promise<void> {
    if (this.destroyed || !this.surfaceEl) return;
    const token = ++this.refreshToken;
    const source = await this.host.readText(this.path);
    if (this.destroyed || token !== this.refreshToken || !this.surfaceEl) return;
    if (source === null) {
      this.disposeCanvas();
      this.surfaceEl.replaceChildren();
      this.showPlaceholder(t("embed.missing", { name: fileNameOf(this.path) }));
      this.ensureLabel();
      return;
    }
    if (this.canvas && source === this.canvas.getSource()) return;

    // Reuse the mounted canvas: rebuilding it is slow and would reset the pan and zoom.
    if (this.canvas) {
      const state = this.canvas.getViewState();
      try {
        this.canvas.setSource(source);
        this.canvas.setViewState(state);
        this.ensureLabel();
        return;
      } catch {
        // Fall through to a full rebuild when the new source cannot be applied in place.
      }
    }

    this.disposeCanvas();
    this.surfaceEl.replaceChildren();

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
        compact: true,
        actions: [
          {
            label: t("embed.openLabel", { name: fileNameOf(this.path) }),
            icon: "external-link",
            onClick: () => this.host.openMap(this.path),
          },
        ],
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
      this.ensureLabel();
      window.requestAnimationFrame(() => {
        if (!this.destroyed) this.canvas?.fit();
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.disposeCanvas();
      this.surfaceEl.replaceChildren();
      this.showPlaceholder(t("embed.failed", { reason }));
      this.ensureLabel();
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

  /** Creates the bordered surface the map fills. */
  private buildShell(): void {
    const host = this.containerEl;
    host.addClass("simple-mind-embed");
    host.empty();
    // Obsidian can unload the child while leaving this element in place, so the shell carries
    // enough state for the plugin to mount it again.
    host.dataset.smPath = this.path;
    host.dataset.smHeight = String(this.height);
    // Inline layout keeps the embed working even if Obsidian has not reloaded styles.css.
    host.style.cssText =
      "display:block;margin:1em 0;border:1px solid var(--smui-hairline,#e3d9c9);" +
      "border-radius:8px;overflow:hidden;background:var(--smui-paper,#faf6f1)";

    this.surfaceEl = host.createDiv({ cls: "simple-mind-embed-surface" });
    this.surfaceEl.style.cssText =
      `position:relative;height:${this.height}px;min-height:240px;overflow:hidden;` +
      `background:var(--smui-paper,#faf6f1)`;
    this.surfaceEl.style.setProperty("--sm-embed-height", `${this.height}px`);
  }

  /**
   * Keeps the map usable when its pane is hidden and shown again.
   *
   * Obsidian can render a background tab while it is hidden, which leaves the map unmounted or
   * fitted against a zero-sized canvas. This re-checks the map once the pane has a real size.
   */
  private observeSurface(): void {
    const surface = this.surfaceEl;
    if (!surface || typeof ResizeObserver === "undefined") return;
    this.sizeObserver = new ResizeObserver(() => {
      const rect = surface.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      this.ensureRendered();
    });
    this.sizeObserver.observe(surface);
  }

  /** Mounts the map again when it is missing, or re-fits it when it scrolled out of view. */
  ensureRendered(): void {
    if (this.destroyed || !this.surfaceEl) return;
    if (!this.canvas || !this.canvas.hasContent()) {
      void this.refresh();
      return;
    }
    if (this.canvas.isContentOffscreen()) this.canvas.fit();
  }

  /** Puts the file name in the bottom-left corner, without a bar behind it. */
  private ensureLabel(): void {
    if (!this.surfaceEl || this.surfaceEl.querySelector(".simple-mind-embed-name")) return;
    const label = this.surfaceEl.createDiv({ cls: "simple-mind-embed-name" });
    label.style.cssText =
      "position:absolute;left:10px;bottom:8px;z-index:5;pointer-events:none;" +
      "background:transparent;color:var(--smui-muted,#7a6f61);font-size:12px;" +
      "line-height:1.4;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
    label.setText(fileNameOf(this.path));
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
