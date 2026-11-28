import { type App, requestUrl, type TFile } from "obsidian";
import type { ExportExtension, ExportHost } from "../../types/export";
import { isImagePath, linkFileTarget } from "./inlineTargets";

/** MIME type used for each supported image extension. */
const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif",
  bmp: "image/bmp",
};

/**
 * Creates the Obsidian-backed export host.
 *
 * @param app Obsidian app.
 * @param getFile Returns the map file being exported.
 */
export function createExportHost(app: App, getFile: () => TFile | null): ExportHost {
  return {
    async resolveImage(source, name) {
      if (source.startsWith("data:")) return source;
      if (!/^https?:/i.test(source)) {
        const vaultImage = await readVaultImage(app, getFile(), name);
        if (vaultImage) return vaultImage;
      }
      return fetchImage(source);
    },

    async save(extension, data) {
      return saveExport(app, getFile(), extension, data);
    },
  };
}

/** Reads a vault image and returns it as a data URL. */
async function readVaultImage(app: App, file: TFile | null, name: string): Promise<string | null> {
  const path = linkFileTarget(name);
  if (!path) return null;
  const target = app.metadataCache.getFirstLinkpathDest(path, file?.path ?? "");
  if (!target || !isImagePath(target.path)) return null;
  const buffer = await app.vault.readBinary(target);
  return buildDataUrl(buffer, mimeFor(target.extension));
}

/** Downloads an image source and returns it as a data URL. */
async function fetchImage(source: string): Promise<string | null> {
  try {
    const response = await requestUrl(source);
    const header =
      Object.entries(response.headers).find(([key]) => key.toLowerCase() === "content-type")?.[1] ??
      "";
    const path = source.split(/[?#]/)[0] ?? source;
    const mime = header.split(";")[0]?.trim() || mimeFor(path.split(".").pop() ?? "");
    return buildDataUrl(response.arrayBuffer, mime);
  } catch (error) {
    console.warn(`[Simple Mind] Could not embed image: ${source}`, error);
    return null;
  }
}

/** Encodes an array buffer as a base64 data URL. */
function buildDataUrl(buffer: ArrayBuffer, mime: string): string {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

/** Returns the MIME type for an image extension. */
function mimeFor(extension: string): string {
  return IMAGE_MIME[extension.toLowerCase()] ?? "application/octet-stream";
}

/** Writes the export beside the map, adding a numeric suffix when taken. */
async function saveExport(
  app: App,
  file: TFile | null,
  extension: ExportExtension,
  data: string | ArrayBuffer,
): Promise<string> {
  const folder = file?.parent?.path ?? "";
  const base = file?.basename ?? "mindmap";
  const name = (suffix: number): string =>
    `${folder ? `${folder}/` : ""}${base}${suffix > 1 ? ` ${suffix}` : ""}.${extension}`;

  let path = name(1);
  for (let suffix = 2; app.vault.getAbstractFileByPath(path); suffix += 1) {
    path = name(suffix);
  }

  if (typeof data === "string") await app.vault.create(path, data);
  else await app.vault.createBinary(path, data);
  return path;
}
