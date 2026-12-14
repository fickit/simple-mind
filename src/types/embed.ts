import type { ExportHost } from "./export";
import type { InlineResourceHost } from "./inline";
import type { SimpleMindSettings } from "./settings";

/** Services an embedded map needs from its host application. */
export interface MapEmbedHost {
  /** Resolves a link target against a note, returning a vault path or null. */
  resolve(target: string, sourcePath: string): string | null;
  /** Reads a vault file as text, returning null when it cannot be read. */
  readText(path: string): Promise<string | null>;
  /** Writes edited map source back to the vault file. */
  writeText(path: string, source: string): Promise<void>;
  /** Opens the full map view for a vault path. */
  openMap(path: string): void;
  /** Opens a map's Markdown source in a new tab. */
  openSource(path: string): void;
  /** Shows a short user-facing message. */
  notify(message: string): void;
  /** Opens the plugin settings tab. */
  openSettings(): void;
  /** Returns the current plugin settings. */
  getSettings(): SimpleMindSettings;
  /** Creates link and image resolution for labels inside the embedded map. */
  inlineResources(path: string): InlineResourceHost;
  /** Creates export and image embedding support for the embedded map. */
  exportHost(path: string): ExportHost;
  /** Whether the host runs on macOS, for shortcut tooltips. */
  isMac: boolean;
}

/** Options used to mount one embedded map. */
export interface MapEmbedOptions {
  /** Vault path of the embedded `.mindmap` file. */
  path: string;
  /** Preview height in pixels. */
  height: number;
  /** Host services for file IO, view opening, and map resources. */
  host: MapEmbedHost;
  /** Called when the embed is removed from the document. */
  onUnload?: () => void;
}
