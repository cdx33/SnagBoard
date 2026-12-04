import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { INBOX_PREFIX, inboxZipPath, type InboxInfo } from "@shared/inbox-schema";
import { getDb } from "../db";
import { inboxPackages } from "../db/schema";
import { ApiError } from "../http";
import { getStorage } from "../storage";

/** Packages waiting to import (SPEC §10), newest first. Kept in the DB, never by listing the bucket. */
export async function listInbox(): Promise<InboxInfo[]> {
  const rows = await getDb().select().from(inboxPackages).orderBy(desc(inboxPackages.createdAt));
  return rows.map((r) => ({
    packageId: r.packageId,
    name: r.name,
    fileName: r.fileName,
    createdAt: r.createdAt.toISOString(),
    screens: r.screens,
    size: r.size,
    figmaUrl: r.figmaUrl,
    url: r.url,
  }));
}

/**
 * Registers a package the packager already uploaded (`POST /api/inbox`). The URL must be this store's
 * `inbox/<packageId>/<fileName>` and the file must be there with the stated size. Publishing the same
 * package again replaces its entry.
 */
export async function addInboxPackage(info: InboxInfo): Promise<InboxInfo> {
  const storage = getStorage();
  const key = inboxZipPath(info.packageId, info.fileName);
  if (storage.keyFromUrl(info.url) !== key) {
    throw new ApiError("unprocessable", `The package URL must point to ${key} in this app's storage.`);
  }
  const stored = await storage.head(key);
  if (!stored) throw new ApiError("unprocessable", "The package zip isn't in storage. Upload it first.");
  if (stored.size !== info.size) throw new ApiError("unprocessable", `The stored zip is ${stored.size} bytes, not ${info.size}.`);

  const values = { ...info, createdAt: new Date(info.createdAt) };
  await getDb()
    .insert(inboxPackages)
    .values(values)
    .onConflictDoUpdate({ target: inboxPackages.packageId, set: { ...values, publishedAt: sql`now()` } });
  return info;
}

/** Removes a package from the inbox and its files from storage. Returns false when it wasn't listed. */
export async function deleteInboxPackage(packageId: string): Promise<boolean> {
  const deleted = await getDb().delete(inboxPackages).where(eq(inboxPackages.packageId, packageId)).returning({ id: inboxPackages.packageId });
  await getStorage().deletePrefix(`${INBOX_PREFIX}${packageId}/`);
  return deleted.length > 0;
}
