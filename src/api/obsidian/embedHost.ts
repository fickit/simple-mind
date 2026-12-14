import { type App, TFile } from "obsidian";
import type { MapEmbedHost } from "../../types/embed";
import type { SimpleMindSettings } from "../../types/settings";

/**
 * Builds the Obsidian-backed services used by embedded map previews.
 *
 * @param app Obsidian app instance.
 * @param getSettings Reads the current plugin settings.
 * @param openFile Opens a resolved mind map file in its map view.
 */
export function createMapEmbedHost(
  app: App,
  getSettings: () => SimpleMindSettings,
  openFile: (file: TFile) => void,
): MapEmbedHost {
  return {
    resolve(target, sourcePath) {
      return app.metadataCache.getFirstLinkpathDest(target, sourcePath)?.path ?? null;
    },
    async readText(path) {
      const file = app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) return null;
      try {
        return await app.vault.read(file);
      } catch (error) {
        console.warn(`[Simple Mind] Could not read embedded map: ${path}`, error);
        return null;
      }
    },
    getSettings,
    openMap(path) {
      const file = app.vault.getAbstractFileByPath(path);
      if (file instanceof TFile) openFile(file);
    },
  };
}
