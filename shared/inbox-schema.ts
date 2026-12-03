import { z } from "zod";

/**
 * `inbox/<packageId>/info.json` — written by the packager next to the zip it publishes to Blob
 * (docs/PACKAGER.md "Publishing to the inbox"), listed by the import wizard (SPEC §10 "Choose package").
 */
export const INBOX_PREFIX = "inbox/";

export const inboxInfoSchema = z.object({
  packageId: z.string().regex(/^pkg_[A-Za-z0-9]+$/),
  name: z.string().min(1),
  fileName: z.string().regex(/\.snagpkg\.zip$/),
  createdAt: z.iso.datetime({ offset: true }),
  screens: z.number().int().positive(),
  size: z.number().int().positive(),
  figmaUrl: z.url(),
  /** Public Blob URL of the zip; the browser downloads it from here. */
  url: z.url(),
});

export type InboxInfo = z.infer<typeof inboxInfoSchema>;

export function inboxZipPath(packageId: string, fileName: string): string {
  return `${INBOX_PREFIX}${packageId}/${fileName}`;
}

export function inboxInfoPath(packageId: string): string {
  return `${INBOX_PREFIX}${packageId}/info.json`;
}
