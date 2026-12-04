import { z } from "zod";

/**
 * An inbox entry (SPEC §10 "Choose package"): the packager uploads the zip to storage at
 * `inbox/<packageId>/<fileName>` and registers this through `POST /api/inbox` (docs/PACKAGER.md);
 * `GET /api/inbox` lists them for the import wizard.
 */
export const INBOX_PREFIX = "inbox/";

export const inboxInfoSchema = z.object({
  packageId: z.string().regex(/^pkg_[A-Za-z0-9]+$/),
  name: z.string().min(1).max(500),
  fileName: z.string().regex(/^[A-Za-z0-9._-]+\.snagpkg\.zip$/),
  createdAt: z.iso.datetime({ offset: true }),
  screens: z.number().int().positive(),
  size: z.number().int().positive().max(2_000_000_000),
  figmaUrl: z.url(),
  /** Public storage URL of the zip; the browser downloads it from here. */
  url: z.url(),
});

export type InboxInfo = z.infer<typeof inboxInfoSchema>;

export function inboxZipPath(packageId: string, fileName: string): string {
  return `${INBOX_PREFIX}${packageId}/${fileName}`;
}
