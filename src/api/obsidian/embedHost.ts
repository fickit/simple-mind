import { type App, Notice, Platform, TFile } from "obsidian";
import type { MapEmbedHost } from "../../types/embed";
import type { SimpleMindSettings } from "../../types/settings";
import { createExportHost } from "./exportHost";
import { createInlineResourceHost } from "./inlineResources";

/**
 * Builds the Obsidian-backed services used by embedded maps.
 *
 * @param app Obsidian app instance.
 * @param getSettings Reads the current plugin settings.
 * @param openMapView Opens a resolved mind map file in its map view.
 * @param openSettings Opens the plugin settings tab.
 */
export function createMapEmbedHost(
  app: App,
  getSettings: () => SimpleMindSettings,
  openMapView: (file: TFile) => void,
  openSettings: () => void,
): MapEmbedHost {
  const fileAt = (path: string): TFile | null => {
    const file = app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  };

  return {
    resolve(target, sourcePath) {
      return app.metadataCache.getFirstLinkpathDest(target, sourcePath)?.path ?? null;
    },
    async readText(path) {
      const file = fileAt(path);
      if (!file) return null;
      try {
        return await app.vault.read(file);
      } catch (error) {
        console.warn(`[Simple Mind] Could not read embedded map: ${path}`, error);
        return null;
      }
    },
    async writeText(path, source) {
      const file = fileAt(path);
      if (!file) return;
      try {
        await app.vault.modify(file, source);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        new Notice(`Simple Mind: Could not save ${path}: ${reason}`);
      }
    },
    openMap(path) {
      const file = fileAt(path);
      if (file) openMapView(file);
    },
    openSource(path) {
      const file = fileAt(path);
      if (!file) return;
      const leaf = app.workspace.getLeaf("tab");
      void leaf.openFile(file).then(() =>
        leaf.setViewState({
          ...leaf.getViewState(),
          type: "markdown",
          state: { file: file.path, mode: "source" },
        }),
      );
    },
    notify(message) {
      new Notice(`Simple Mind: ${message}`);
    },
    openSettings,
    getSettings,
    inlineResources(path) {
      return createInlineResourceHost(app, () => path);
    },
    exportHost(path) {
      return createExportHost(app, () => fileAt(path));
    },
    isMac: Platform.isMacOS,
  };
}
