/** Formats a mind map can be exported to. */
export type ExportFormat = "png" | "svg" | "markdown";

/** File extension for each export format. */
export type ExportExtension = "png" | "svg" | "md";

/** Host services the exporter needs from the view. */
export interface ExportHost {
  /**
   * Resolves an inline image to a data URL.
   *
   * @param source Current image source, possibly an app or http URL.
   * @param name Vault target or alt text recorded on the image.
   * @returns A data URL, or null when the image cannot be read.
   */
  resolveImage: (source: string, name: string) => Promise<string | null>;
  /**
   * Writes export data next to the map file.
   *
   * @param extension Target extension.
   * @param data Text or binary contents.
   * @returns The saved vault path, with a numeric suffix when the name is taken.
   */
  save: (extension: ExportExtension, data: string | ArrayBuffer) => Promise<string>;
}
