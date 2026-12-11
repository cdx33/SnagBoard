import { LIMITS } from "@shared/constants";
import { sniffBlob } from "./decode";
import { ACCEPTED_MIME, unsupportedMessage } from "./image-sniff";

/**
 * The gate for a screenshot file (SPEC §6.1): a PNG, JPEG or WebP up to 15 MB, decided by what the file *is* (its first bytes),
 * not by `file.type` or the extension — a drop or paste can have an empty or wrong type, and a `.HEIC` can claim to be anything.
 */
export type CheckedFile = { file: File } | { problem: string };

/** The file, with its `type` set from the content (so uploads and storage paths get the right extension), or what is wrong with it. */
export async function checkImageFile(file: File): Promise<CheckedFile> {
  const name = file.name || "That file";
  if (file.size > LIMITS.buildShotMaxBytes) return { problem: `${file.name || "That image"} is larger than 15 MB. Use a smaller screenshot.` };
  const sniff = await sniffBlob(file);
  const problem = unsupportedMessage(name, sniff);
  if (problem) return { problem };
  const mime = ACCEPTED_MIME[sniff.kind]!;
  return { file: file.type === mime ? file : new File([file], file.name, { type: mime, lastModified: file.lastModified }) };
}
