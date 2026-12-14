import {
  type EventRef,
  MarkdownView,
  type MarkdownPostProcessorContext,
  type Menu,
  Notice,
  Plugin,
  type TAbstractFile,
  TFile,
  View,
  type WorkspaceLeaf,
} from "obsidian";
import { createMapEmbedHost } from "./api/obsidian/embedHost";
import { loadPluginData, savePluginData } from "./api/obsidian/settings";
import { createEmbedExtension } from "./components/embed/embedExtension";
import { embedHeight, embedNodeTarget } from "./components/embed/embedSource";
import { MapEmbed } from "./components/embed/MapEmbed";
import { SettingsTab } from "./components/settings/SettingsTab";
import { isSourceMode } from "./components/source/SourceModeGuard";
import { switchToMap, switchToSource } from "./components/source/SourceSwitch";
import { FILE_EXTENSION, VIEW_TYPE_MAP } from "./config/constants";
import { DEFAULT_SETTINGS } from "./config/defaults";
import { setLanguage, t } from "./config/i18n";
import { MindMapView } from "./pages/MindMapView";
import type { MapEmbedHost } from "./types/embed";
import type { SimpleMindSettings, SimpleMindSettingsHost } from "./types/settings";
import type { MapViewState } from "./types/view";

/** Main Obsidian plugin entry point. */
export default class SimpleMindPlugin extends Plugin implements SimpleMindSettingsHost {
  /** Current plugin settings. */
  settings: SimpleMindSettings = DEFAULT_SETTINGS;

  private viewStates: Record<string, MapViewState> = {};
  private embedHost!: MapEmbedHost;
  private readonly embeds = new Set<MapEmbed>();
  private readonly openAsMapMenus = new WeakSet<Menu>();
  private statusBarEl: HTMLElement | null = null;
  private newMapRibbonEl: HTMLElement | null = null;
  private readonly commandIds = [
    "toggle-map-source",
    "new-mind-map",
    "add-child",
    "add-sibling",
    "delete-node",
    "edit-node",
    "undo-map",
    "redo-map",
    "fit-map",
    "add-summary",
    "export-map-png",
    "export-map-svg",
    "export-map-markdown",
  ];

  /** Registers the map view, commands, settings, and file-open fallbacks. */
  async onload(): Promise<void> {
    const stored = await loadPluginData(this);
    this.settings = stored.settings;
    this.viewStates = stored.viewStates;
    setLanguage(this.settings.language);

    this.registerView(
      VIEW_TYPE_MAP,
      (leaf) =>
        new MindMapView(
          leaf,
          () => this.settings,
          () => this.openSettingsTab(),
          {
            load: (path) => this.viewStates[path],
            save: (path, state) => this.storeViewState(path, state),
          },
        ),
    );
    this.registerCommands();
    this.registerStatusBar();
    this.registerRibbon();
    this.registerOpenAsMapMenu();
    this.addSettingTab(new SettingsTab(this.app, this));
    this.registerFileHandlers();
    this.registerFileExtension();
    this.embedHost = createMapEmbedHost(
      this.app,
      () => this.settings,
      (file) => this.openMapFile(file),
      () => this.openSettingsTab(),
    );
    this.registerMapEmbeds();
    this.registerEditorExtension(
      createEmbedExtension(
        this.embedHost,
        () => this.app.workspace.getActiveFile()?.path ?? "",
        this.embeds,
      ),
    );
    this.registerEmbedWatcher();
    this.registerEmbedRefresh();
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (!this.viewStates[file.path]) return;
        delete this.viewStates[file.path];
        void this.saveSettings();
      }),
    );
    this.updateStatusBar();
  }

  /** Persists settings and per-file view states. */
  async saveSettings(): Promise<void> {
    await savePluginData(this, { settings: this.settings, viewStates: this.viewStates });
  }

  /** Remembers a map's pan, zoom, and selection for its next open. */
  private storeViewState(path: string, state: MapViewState): void {
    this.viewStates[path] = state;
    void this.saveSettings();
  }

  /** Reapplies settings to every open map view and embedded map. */
  refreshMapViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_MAP)) {
      const view = leaf.view;
      if (view instanceof MindMapView) view.refreshSettings();
    }
    this.forEachEmbed(null, (embed) => embed.refreshSettings());
  }

  /** Registers the Markdown post processor that replaces map embeds with live maps. */
  private registerMapEmbeds(): void {
    const mount = (element: HTMLElement, context: MarkdownPostProcessorContext): void => {
      const selector = ".internal-embed, .file-embed, [data-embed]";
      for (const node of Array.from(element.querySelectorAll<HTMLElement>(selector))) {
        this.mountEmbed(node, context.sourcePath, context);
      }
    };

    this.registerMarkdownPostProcessor((element, context) => {
      mount(element, context);
      // Obsidian may fill file embeds after the post processor runs.
      window.setTimeout(() => {
        if (element.isConnected) mount(element, context);
      }, 0);
    });
  }

  /**
   * Replaces one Obsidian embed node with an editable map.
   *
   * @param node Rendered embed node.
   * @param sourcePath Path of the note containing the embed.
   * @param context Reading-mode context that owns the embed's lifecycle.
   */
  private mountEmbed(
    node: HTMLElement,
    sourcePath: string,
    context?: MarkdownPostProcessorContext,
  ): void {
    if (node.classList.contains("simple-mind-embed") || !node.isConnected) return;
    if (node.closest(".simple-mind-embed")) return;
    // Never rewrite editor DOM: CodeMirror would sync the replacement back into the note.
    if (node.closest(".cm-editor")) return;
    const target = embedNodeTarget(node);
    if (!target) return;

    const path = this.embedHost.resolve(target, sourcePath);
    if (!path) return;

    const wrapper = node.ownerDocument.createElement("div");
    node.replaceWith(wrapper);
    const embed = new MapEmbed(wrapper, {
      path,
      height: embedHeight(node.getAttribute("alt")),
      host: this.embedHost,
      onUnload: () => this.embeds.delete(embed),
    });
    this.embeds.add(embed);
    if (context) context.addChild(embed);
    else void embed.onload();
  }

  /**
   * Mounts a map back into a shell Obsidian unloaded but left in the document.
   *
   * @param shell Rendered embed frame that has no mounted map.
   */
  private remountShell(shell: HTMLElement): void {
    const path = shell.dataset.smPath;
    if (!path || shell.querySelector(".simple-mind-map")) return;
    for (const embed of this.embeds) {
      if (embed.containerEl === shell) return;
    }
    const embed = new MapEmbed(shell, {
      path,
      height: embedHeight(shell.dataset.smHeight ?? null),
      host: this.embedHost,
      onUnload: () => this.embeds.delete(embed),
    });
    this.embeds.add(embed);
    void embed.onload();
  }

  /**
   * Replaces native map embeds in Reading view.
   *
   * Reading view only: CodeMirror treats DOM changes inside its content as text edits, so Live
   * Preview embeds are rendered through the editor extension instead of by rewriting its DOM.
   */
  private registerEmbedWatcher(): void {
    let frame: number | null = null;
    const scan = (): void => {
      frame = null;
      this.forEachEmbed(null, () => {});
      const sourcePath = this.app.workspace.getActiveFile()?.path ?? "";
      const selector = ".internal-embed, .file-embed";
      const roots = document.querySelectorAll<HTMLElement>(".markdown-preview-view");
      for (const root of Array.from(roots)) {
        for (const node of Array.from(root.querySelectorAll<HTMLElement>(selector))) {
          this.mountEmbed(node, sourcePath);
        }
        for (const shell of Array.from(root.querySelectorAll<HTMLElement>(".simple-mind-embed"))) {
          this.remountShell(shell);
        }
      }
    };
    const schedule = (): void => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(scan);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () => {
        schedule();
        this.forEachEmbed(null, (embed) => embed.ensureRendered());
      }),
    );
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        schedule();
        this.forEachEmbed(null, (embed) => embed.ensureRendered());
      }),
    );
    this.register(() => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    });
    schedule();
  }

  /** Refreshes embedded maps when their source or the app theme changes. */
  private registerEmbedRefresh(): void {
    this.registerEvent(this.app.workspace.on("css-change", () => this.refreshEmbedThemes()));

    // The map view saves on every edit, so a burst of writes refreshes the embeds once.
    const pending = new Map<string, number>();
    const scheduleRefresh = (path: string): void => {
      const running = pending.get(path);
      if (running !== undefined) window.clearTimeout(running);
      pending.set(
        path,
        window.setTimeout(() => {
          pending.delete(path);
          this.refreshEmbeds(path);
        }, 60),
      );
    };
    this.register(() => {
      for (const timer of pending.values()) window.clearTimeout(timer);
      pending.clear();
    });

    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (file instanceof TFile && file.extension === FILE_EXTENSION) {
          scheduleRefresh(file.path);
        }
      }),
    );
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        if (file instanceof TFile && file.extension === FILE_EXTENSION) {
          this.refreshEmbeds(oldPath);
        }
      }),
    );

    const body = document.body;
    let lastDark = body.classList.contains("theme-dark");
    let frame: number | null = null;
    const observer = new MutationObserver(() => {
      const dark = body.classList.contains("theme-dark");
      if (dark === lastDark) return;
      lastDark = dark;
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        this.refreshEmbedThemes();
      });
    });
    observer.observe(body, { attributes: true, attributeFilter: ["class"] });
    this.register(() => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    });
  }

  /** Runs an action over live embeds, optionally limited to one source file. */
  private forEachEmbed(path: string | null, action: (embed: MapEmbed) => void): void {
    for (const embed of [...this.embeds]) {
      if (!embed.containerEl.isConnected) {
        embed.onunload();
        this.embeds.delete(embed);
        continue;
      }
      if (!path || embed.path === path) action(embed);
    }
  }

  /** Reloads embedded maps from disk, optionally limited to one source file. */
  refreshEmbeds(path?: string): void {
    this.forEachEmbed(path ?? null, (embed) => void embed.refresh());
  }

  /** Reapplies light or dark tokens to embedded maps. */
  private refreshEmbedThemes(): void {
    this.forEachEmbed(null, (embed) => embed.refreshTheme());
  }

  /** Opens a mind map file in the map view in a new tab. */
  openMapFile(file: TFile): void {
    const leaf = this.app.workspace.getLeaf("tab");
    void switchToMap(leaf, file).then(() => this.updateStatusBar());
  }

  /** Opens the Simple Mind settings tab. */
  openSettingsTab(): void {
    const setting = (
      this.app as unknown as {
        setting?: { open(): void; openTabById(id: string): void };
      }
    ).setting;
    setting?.open();
    setting?.openTabById("simple-mind");
  }

  /** Applies a language change to commands, ribbon, status bar, and views. */
  refreshLanguage(): void {
    setLanguage(this.settings.language);
    this.statusBarEl?.setText(t("status.openMap"));
    this.newMapRibbonEl?.setAttribute("aria-label", t("ribbon.newMap"));
    this.reRegisterCommands();
    this.refreshMapViews();
    this.updateStatusBar();
  }

  /** Registers command-palette actions for the map. */
  private registerCommands(): void {
    this.addCommand({
      id: "toggle-map-source",
      name: t("command.toggle"),
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (!file || file.extension !== FILE_EXTENSION) return false;
        if (!checking) void this.toggleActiveLeaf();
        return true;
      },
    });

    this.addCommand({
      id: "new-mind-map",
      name: t("command.newMap"),
      callback: () => {
        void this.createMindMap();
      },
    });

    this.addMapCommand(
      "add-child",
      t("command.addChild"),
      (view) => view.canEdit() && !!view.getSelectedId(),
      (view) => view.addChildNode(),
    );
    this.addMapCommand(
      "add-sibling",
      t("command.addSibling"),
      (view) => view.canEdit() && !!view.getSelectedId(),
      (view) => view.addSibling(),
    );
    this.addMapCommand(
      "delete-node",
      t("command.delete"),
      (view) => view.canDeleteSelected(),
      (view) => view.deleteSelected(),
    );
    this.addMapCommand(
      "edit-node",
      t("command.edit"),
      (view) => view.canEdit() && !!view.getSelectedId(),
      (view) => view.editSelected(),
    );
    this.addMapCommand(
      "undo-map",
      t("command.undo"),
      (view) => view.canUndo(),
      (view) => view.undo(),
    );
    this.addMapCommand(
      "redo-map",
      t("command.redo"),
      (view) => view.canRedo(),
      (view) => view.redo(),
    );
    this.addMapCommand(
      "fit-map",
      t("command.fit"),
      () => true,
      (view) => view.fit(),
    );
    this.addMapCommand(
      "add-summary",
      t("command.addSummary"),
      (view) => view.canAddSummary(),
      (view) => view.addSummary(),
    );
    this.addMapCommand(
      "export-map-png",
      t("command.exportPng"),
      () => true,
      (view) => view.exportMap("png"),
    );
    this.addMapCommand(
      "export-map-svg",
      t("command.exportSvg"),
      () => true,
      (view) => view.exportMap("svg"),
    );
    this.addMapCommand(
      "export-map-markdown",
      t("command.exportMarkdown"),
      () => true,
      (view) => view.exportMap("markdown"),
    );
  }

  /** Removes and re-adds commands so translated names take effect. */
  private reRegisterCommands(): void {
    for (const id of this.commandIds) this.removeCommand(id);
    this.registerCommands();
  }

  /** Adds one command that only appears when its map predicate passes. */
  private addMapCommand(
    id: string,
    name: string,
    isEnabled: (view: MindMapView) => boolean,
    run: (view: MindMapView) => void,
  ): void {
    this.addCommand({
      id,
      name,
      checkCallback: (checking) => {
        const view = this.getActiveMapView();
        if (!view || !isEnabled(view)) return false;
        if (!checking) run(view);
        return true;
      },
    });
  }

  /** Returns the active map view, if any. */
  private getActiveMapView(): MindMapView | null {
    return this.app.workspace.getActiveViewOfType(MindMapView);
  }

  /** Creates and opens a new `.mindmap` file. */
  private async createMindMap(): Promise<void> {
    try {
      const base = t("newMap.defaultName");
      let path = `${base}.mindmap`;
      let index = 2;
      while (this.app.vault.getAbstractFileByPath(path)) {
        path = `${base} ${index}.mindmap`;
        index += 1;
      }
      const file = await this.app.vault.create(path, `# ${t("newMap.root")}\n`);
      await this.app.workspace.getLeaf("tab").openFile(file);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      new Notice(`Simple Mind: ${t("notice.newMapFailed", { reason })}`);
    }
  }

  /** Registers the clickable status bar action for source-mode files. */
  private registerStatusBar(): void {
    this.statusBarEl = this.addStatusBarItem();
    this.statusBarEl.addClass("mod-clickable");
    this.statusBarEl.setText(t("status.openMap"));
    this.statusBarEl.addEventListener("click", () => {
      void this.toggleActiveLeaf(true);
    });
  }

  /** Registers the new-map ribbon action. */
  private registerRibbon(): void {
    this.newMapRibbonEl = this.addRibbonIcon("file-plus", t("ribbon.newMap"), () => {
      void this.createMindMap();
    });
  }

  /** Adds "Open as mind map" to file and leaf menus. */
  private registerOpenAsMapMenu(): void {
    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file, _source, leaf) => {
        this.addOpenAsMapItem(menu, file, leaf);
      }),
    );

    // Obsidian's view "more options" (three-dot) menu emits an untyped event.
    type LeafMenuHost = {
      on(name: "leaf-menu", callback: (menu: Menu, leaf: WorkspaceLeaf) => void): EventRef;
    };
    this.registerEvent(
      (this.app.workspace as unknown as LeafMenuHost).on("leaf-menu", (menu, leaf) => {
        if (leaf.view instanceof MarkdownView) {
          this.addOpenAsMapItem(menu, leaf.view.file, leaf);
        }
      }),
    );
  }

  /**
   * Adds the open-as-map entry to one menu for a Markdown file.
   *
   * @param menu Menu receiving the item.
   * @param file File the menu targets.
   * @param leaf Leaf the action should replace, when known.
   */
  private addOpenAsMapItem(
    menu: Menu,
    file: TAbstractFile | null | undefined,
    leaf?: WorkspaceLeaf,
  ): void {
    if (
      !(file instanceof TFile) ||
      (file.extension !== "md" && file.extension !== FILE_EXTENSION)
    ) {
      return;
    }
    if (this.openAsMapMenus.has(menu)) return;
    this.openAsMapMenus.add(menu);
    menu.addItem((item) =>
      item
        .setTitle(t("menu.openAsMap"))
        .setIcon("network")
        .onClick(() => {
          const target = leaf ?? this.app.workspace.getLeaf("tab");
          void this.openAsMap(target, file);
        }),
    );
  }

  /** Switches one leaf from Markdown to the map view for an existing note. */
  private async openAsMap(leaf: WorkspaceLeaf, file: TFile): Promise<void> {
    await switchToMap(leaf, file);
    this.updateStatusBar();
  }

  /** Re-opens `.mindmap` files in the map view when Obsidian uses Markdown. */
  private registerFileHandlers(): void {
    this.registerEvent(this.app.workspace.on("file-open", (file) => this.scheduleMapOpen(file)));
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", () =>
        this.scheduleMapOpen(this.app.workspace.getActiveFile()),
      ),
    );
  }

  /**
   * Maps `.mindmap` to the custom view without breaking plugin load when the
   * extension is already claimed.
   */
  private registerFileExtension(): void {
    try {
      this.registerExtensions([FILE_EXTENSION], VIEW_TYPE_MAP);
    } catch (error) {
      console.warn(
        `Simple Mind: .${FILE_EXTENSION} is already registered. The map view opens through the ribbon, command, or file-open fallback.`,
        error,
      );
    }
  }

  /**
   * Defers the view check until Obsidian finishes opening the file.
   *
   * @param file File reported by the workspace event.
   */
  private scheduleMapOpen(file: TFile | null): void {
    if (!file || file.extension !== FILE_EXTENSION) {
      this.updateStatusBar();
      return;
    }

    window.setTimeout(() => {
      void this.openMapIfNeeded(file);
    }, 0);
  }

  /**
   * Switches a Markdown view to the map view unless source mode was requested.
   *
   * @param file File that was opened.
   */
  private async openMapIfNeeded(file: TFile): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(View);
    const activeFile = this.app.workspace.getActiveFile();
    if (!view || !activeFile || activeFile.path !== file.path) return;
    if (!(view instanceof MarkdownView)) {
      this.updateStatusBar();
      return;
    }
    if (isSourceMode(view.leaf, activeFile.path)) {
      this.updateStatusBar();
      return;
    }

    await switchToMap(view.leaf, activeFile);
    this.updateStatusBar();
  }

  /**
   * Toggles the active leaf between the map view and the native editor.
   *
   * @param showNotice Whether to explain why nothing happened when no map file is active.
   */
  private async toggleActiveLeaf(showNotice = false): Promise<void> {
    const view = this.app.workspace.getActiveViewOfType(View);
    const file = this.app.workspace.getActiveFile();
    if (!view || !file || file.extension !== FILE_EXTENSION) {
      if (showNotice) new Notice(t("notice.openMapFirst"));
      return;
    }

    if (view instanceof MindMapView) {
      await switchToSource(view.leaf, file);
    } else if (view instanceof MarkdownView) {
      await switchToMap(view.leaf, file);
    } else if (showNotice) {
      new Notice(t("notice.unsupportedView"));
    }
    this.updateStatusBar();
  }

  /** Shows the status bar action only for `.mindmap` files in source mode. */
  private updateStatusBar(): void {
    if (!this.statusBarEl) return;

    const view = this.app.workspace.getActiveViewOfType(View);
    const file = this.app.workspace.getActiveFile();
    const visible = !!file && file.extension === FILE_EXTENSION && view instanceof MarkdownView;
    this.statusBarEl.style.display = visible ? "" : "none";
  }
}
