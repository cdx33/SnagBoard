import "server-only";
import { del, list } from "@vercel/blob";
import { getEnv } from "../env";

export function blobToken(): string {
  return getEnv().BLOB_READ_WRITE_TOKEN;
}

/** Every blob under a prefix (follows the list cursor). */
export async function listBlobs(prefix: string) {
  const blobs: Awaited<ReturnType<typeof list>>["blobs"] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000, token: blobToken() });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

/** Deletes every blob under a prefix. Returns how many were deleted. */
export async function deleteBlobPrefix(prefix: string): Promise<number> {
  if (!prefix.endsWith("/")) throw new Error("Blob prefix must end with /");
  const blobs = await listBlobs(prefix);
  for (let i = 0; i < blobs.length; i += 1000) {
    await del(
      blobs.slice(i, i + 1000).map((b) => b.url),
      { token: blobToken() },
    );
  }
  return blobs.length;
}

/** True when a URL is a public URL of *this* Blob store under the given prefix. */
export function isOwnBlobUrl(url: string, prefix: string, storeHost: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.host === storeHost && u.pathname.startsWith(`/${prefix}`) && !u.search;
  } catch {
    return false;
  }
}

/**
 * Host of this store's public URLs (`<storeId>.public.blob.vercel-storage.com`). The store id is
 * the 4th `_`-separated part of the read/write token (`vercel_blob_rw_<storeId>_<secret>`).
 */
export function blobStoreHost(): string {
  const storeId = blobToken().split("_")[3];
  if (!storeId) throw new Error("BLOB_READ_WRITE_TOKEN has an unexpected format");
  return `${storeId.toLowerCase()}.public.blob.vercel-storage.com`;
}
