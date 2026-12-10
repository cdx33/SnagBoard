import type { StorageDriver } from "../env-schema";

/** A signed upload the browser sends with `fetch(url, { method: "PUT", headers, body })`. */
export interface PresignedPut {
  url: string;
  headers: Record<string, string>;
}

export interface PresignPutOptions {
  key: string;
  contentType: string;
  /** Exact byte size of the body; the signature binds it, so a bigger file is refused by the store. */
  size: number;
  /** False: the upload fails when the key already exists. */
  overwrite: boolean;
}

/**
 * File storage (SPEC §3). Keys are paths like `projects/<id>/screens/<key>.webp`; every file is
 * publicly readable at `publicUrl(key)`. Drivers: `r2` (Cloudflare R2) and `local` (dev and tests).
 */
export interface Storage {
  readonly driver: StorageDriver;
  publicUrl(key: string): string;
  /** The key when `url` is a public URL of this store (no query string), else null. */
  keyFromUrl(url: string): string | null;
  presignPut(opts: PresignPutOptions): Promise<PresignedPut>;
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  /** Size of a stored file, or null when it doesn't exist. */
  head(key: string): Promise<{ size: number } | null>;
  /** Copies a file inside the store without downloading it (R2 CopyObject). Returns false when `from` doesn't exist. */
  copy(from: string, to: string): Promise<boolean>;
  /** Deletes every file under `prefix` (must end with `/`). Returns how many were deleted. */
  deletePrefix(prefix: string): Promise<number>;
  /** Throws when the store can't be reached (health check). */
  check(): Promise<void>;
}

const KEY_PATTERN = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;

/** Keys we write: plain path segments, no `..`, no leading or double slashes. */
export function isValidKey(key: string): boolean {
  return key.length <= 512 && KEY_PATTERN.test(key) && !key.split("/").some((s) => s === "." || s === "..");
}

export function assertValidKey(key: string): void {
  if (!isValidKey(key)) throw new Error(`Invalid storage key: ${key}`);
}

export function assertPrefix(prefix: string): void {
  if (!prefix.endsWith("/") || !isValidKey(prefix.slice(0, -1))) throw new Error("Storage prefix must be a key path ending with /");
}

/** `<base>/<key>` with each segment URL-encoded. */
export function joinPublicUrl(base: string, key: string): string {
  return `${base.replace(/\/+$/, "")}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** Inverse of `joinPublicUrl`: the key when `url` sits under `base` and has no query or hash. */
export function keyFromPublicUrl(base: string, url: string): string | null {
  let u: URL;
  let b: URL;
  try {
    u = new URL(url);
    b = new URL(base);
  } catch {
    return null;
  }
  if (u.protocol !== b.protocol || u.host !== b.host || u.search || u.hash || u.username || u.password) return null;
  const basePath = b.pathname.replace(/\/+$/, "");
  if (!u.pathname.startsWith(`${basePath}/`)) return null;
  let key: string;
  try {
    key = u.pathname.slice(basePath.length + 1).split("/").map(decodeURIComponent).join("/");
  } catch {
    return null;
  }
  return isValidKey(key) ? key : null;
}
