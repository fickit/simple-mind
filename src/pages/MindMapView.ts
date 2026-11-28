import { Notice, Platform, Scope, TextFileView, type WorkspaceLeaf } from "obsidian";
import { createExportHost } from "../api/obsidian/exportHost";
import { createInlineResourceHost } from "../api/obsidian/inlineResources";
import { MapCanvas } from "../components/map/MapCanvas";
import { switchToSource } from "../components/source/SourceSwitch";
import { VIEW_TYPE_MAP } from "../config/constants";
import { DEFAULT_SETTINGS } from "../config/defaults";
import type { ExportFormat } from "../types/export";
import type { SimpleMindSettings } from "../types/settings";
import type { MapViewState } from "../types/view";

/** Reads and writes per-file view states through the plugin. */
export interface ViewStateHost {
  load(path: string): MapViewState | undefined;
  save(path: string, state: MapViewState): void;
}

/** Obsidian view that renders a `.mindmap` file as an interactive canvas. */
export class MindMapView extends TextFileView {
  private canvas: MapCanvas | null = null;
  private readonly getSettings: () => SimpleMindSettings;
  private readonly onOpenSettings?: () => void;
  private readonly viewStates?: ViewStateHost;

  /**
   * @param leaf Workspace leaf that owns this view.
   * @param getSettings Reads the current plugin settings.
   * @param onOpenSettings Opens the plugin settings tab.
   * @param viewStates Reads and writes the per-file pan, zoom, and selection.
   */
  constructor(
    leaf: WorkspaceLeaf,
    getSettings: () => SimpleMindSettings = () => DEFAULT_SETTINGS,
    onOpenSettings?: () => void,
    viewStates?: ViewStateHost,
  ) {
    super(leaf);
    this.getSettings = getSettings;
    this.onOpenSettings = onOpenSettings;
    this.viewStates = viewStates;
  }

  /** Returns the custom view type. */
  getViewType(): string {
    return VIEW_TYPE_MAP;
  }

  /** Returns the tab title. */
  getDisplayText(): string {
    return this.file?.basename ?? "Mind map";
  }

  /** Returns the tab icon. */
  getIcon(): string {
    return "network";
  }

  /** Builds the map canvas and theme-change listener. */
  async onOpen(): Promise<void> {
    if (!this.scope) {
      this.scope = new Scope(this.app.scope);
      this.scope.register(["Mod"], "B", () => {
        this.canvas?.toggleBoldStyle();
        return false;
      });
      this.scope.register(["Mod"], "I", () => {
        this.canvas?.toggleItalicStyle();
        return false;
      });
      this.scope.register(["Mod"], "U", () => {
        this.canvas?.toggleUnderlineStyle();
        return false;
      });
      this.scope.register(["Mod", "Shift"], "L", () => {
        this.canvas?.setTextAlign("left");
        return false;
      });
      this.scope.register(["Mod", "Shift"], "E", () => {
        this.canvas?.setTextAlign("center");
        return false;
      });
      this.scope.register(["Mod", "Shift"], "R", () => {
        this.canvas?.setTextAlign("right");
        return false;
      });
    }
    this.contentEl.empty();
    this.contentEl.addClass("simple-mind-view");
    this.canvas = new MapCanvas(this.contentEl, {
      onSource: () => {
        void this.openSource();
      },
      onChange: (source) => {
        this.data = source;
        this.requestSave();
      },
      onNotice: (message) => {
        new Notice(`Simple Mind: ${message}`);
      },
      onOpenSettings: this.onOpenSettings,
      settings: this.getSettings(),
      inlineResources: createInlineResourceHost(this.app, () => this.file?.path ?? ""),
      exportHost: createExportHost(this.app, () => this.file),
      isMac: Platform.isMacOS,
    });
    if (this.data) {
      this.canvas.setSource(this.data);
      this.restoreViewState();
    }
    this.registerEvent(this.app.workspace.on("css-change", () => this.canvas?.refreshTheme()));

    let frame: number | null = null;
    const body = this.contentEl.ownerDocument.body;
    let lastDark = body.classList.contains("theme-dark");
    const observer = new MutationObserver(() => {
      const dark = body.classList.contains("theme-dark");
      if (dark === lastDark) return;
      lastDark = dark;
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        this.canvas?.refreshTheme();
      });
    });
    observer.observe(body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    this.register(() => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    });
  }

  /** Releases the renderer and DOM. */
  async onClose(): Promise<void> {
    this.saveViewState();
    this.canvas?.destroy();
    this.canvas = null;
    this.scope = null;
    this.contentEl.empty();
  }

  /**
   * Loads file content into the canvas.
   *
   * @param data Current file content.
   * @param clear Whether a different file is being loaded.
   */
  setViewData(data: string, clear: boolean): void {
    this.data = data;
    if (clear) this.contentEl.scrollTop = 0;
    if (!clear && data === this.canvas?.getSource()) return;
    this.canvas?.setSource(data);
    if (clear) this.restoreViewState();
  }

  /** Returns the source text to save. */
  getViewData(): string {
    return this.canvas?.getSource() ?? this.data ?? "";
  }

  /** Resets the view for an empty file. */
  clear(): void {
    this.data = "";
    this.canvas?.setSource("");
  }

  /** Reapplies plugin defaults and custom themes. */
  refreshSettings(): void {
    this.canvas?.updateSettings(this.getSettings());
  }

  /** Adds a child to the selected node. */
  addChildNode(): void {
    this.canvas?.addChild();
  }

  /** Adds a sibling after the selected node. */
  addSibling(): void {
    this.canvas?.addSibling();
  }

  /** Deletes the selected node. */
  deleteSelected(): void {
    this.canvas?.deleteSelected();
  }

  /** Returns true when the selected siblings can become a summary. */
  canAddSummary(): boolean {
    return this.canvas?.canAddSummary() ?? false;
  }

  /** Adds a summary for the selected siblings. */
  addSummary(): void {
    this.canvas?.addSummary();
  }

  /**
   * Exports the whole map beside its file.
   *
   * @param format Target format.
   */
  exportMap(format: ExportFormat): void {
    void this.canvas?.exportMap(format);
  }

  /** Edits the selected node. */
  editSelected(): void {
    this.canvas?.editSelected();
  }

  /** Undoes the last map command. */
  undo(): void {
    this.canvas?.undo();
  }

  /** Redoes the last undone map command. */
  redo(): void {
    this.canvas?.redo();
  }

  /** Fits the map into the view. */
  fit(): void {
    this.canvas?.fit();
  }

  /** Returns true when editing commands are available. */
  canEdit(): boolean {
    return this.canvas?.canEdit() ?? false;
  }

  /** Returns true when the selected node can be deleted. */
  canDeleteSelected(): boolean {
    return this.canvas?.canDeleteSelected() ?? false;
  }

  /** Returns true when undo is available. */
  canUndo(): boolean {
    return this.canvas?.canUndo() ?? false;
  }

  /** Returns true when redo is available. */
  canRedo(): boolean {
    return this.canvas?.canRedo() ?? false;
  }

  /** Returns the selected node id. */
  getSelectedId(): string | null {
    return this.canvas?.getSelectedId() ?? null;
  }

  /** Switches the same leaf to Obsidian's native Markdown editor. */
  private async openSource(): Promise<void> {
    const file = this.file;
    if (!file) return;
    this.saveViewState();
    await switchToSource(this.leaf, file);
  }

  /** Remembers the pan, zoom, and selection of the open file. */
  private saveViewState(): void {
    const path = this.file?.path;
    if (!path || !this.canvas) return;
    this.viewStates?.save(path, this.canvas.getViewState());
  }

  /** Applies the stored pan, zoom, and selection of the open file. */
  private restoreViewState(): void {
    const path = this.file?.path;
    if (!path) return;
    const state = this.viewStates?.load(path);
    if (state) this.canvas?.setViewState(state);
  }
}
