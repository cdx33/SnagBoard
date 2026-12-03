import "server-only";
import { INBOX_PREFIX, inboxInfoSchema, type InboxInfo } from "@shared/inbox-schema";
import { deleteBlobPrefix, listBlobs } from "../blob";

/** Packages waiting to import (SPEC §10): every `inbox/<packageId>/info.json`, newest first. */
export async function listInbox(): Promise<InboxInfo[]> {
  const blobs = await listBlobs(INBOX_PREFIX);
  const zips = new Set(blobs.filter((b) => b.pathname.endsWith(".snagpkg.zip")).map((b) => b.pathname));
  const infos = await Promise.all(
    blobs
      .filter((b) => b.pathname.endsWith("/info.json"))
      .map(async (b) => {
        try {
          const res = await fetch(b.url, { cache: "no-store" });
          if (!res.ok) return null;
          const parsed = inboxInfoSchema.safeParse(await res.json());
          if (!parsed.success) return null;
          // Skip half-published or half-deleted packages.
          return zips.has(`${INBOX_PREFIX}${parsed.data.packageId}/${parsed.data.fileName}`) ? parsed.data : null;
        } catch {
          return null;
        }
      }),
  );
  return infos.filter((i): i is InboxInfo => i !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteInboxPackage(packageId: string): Promise<number> {
  return deleteBlobPrefix(`${INBOX_PREFIX}${packageId}/`);
}
