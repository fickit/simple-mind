import type { SimpleMindSettings } from "./settings";

/** Services an embedded map preview needs from its host application. */
export interface MapEmbedHost {
  /** Resolves a link target against a note, returning a vault path or null. */
  resolve(target: string, sourcePath: string): string | null;
  /** Reads a vault file as text, returning null when it cannot be read. */
  readText(path: string): Promise<string | null>;
  /** Returns the current plugin settings. */
  getSettings(): SimpleMindSettings;
  /** Opens the full map view for a vault path. */
  openMap(path: string): void;
}

/** Options used to mount one embedded map preview. */
export interface MapEmbedOptions {
  /** Vault path of the embedded `.mindmap` file. */
  path: string;
  /** Preview height in pixels. */
  height: number;
  /** Host services for resolution, reading, and opening maps. */
  host: MapEmbedHost;
  /** Called when the preview is removed from the document. */
  onUnload?: () => void;
}
