import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { localUploadQuery } from "./local-signing";
import { assertPrefix, assertValidKey, joinPublicUrl, keyFromPublicUrl, type Storage } from "./types";

export interface LocalStorageConfig {
  driver: "local";
  /** Folder holding the files (default `./.storage`). */
  dir: string;
  /** Public base URL served by `/api/storage/[...key]`. */
  publicUrl: string;
  /** Signs upload URLs (the app's SESSION_SECRET); not needed for server-side writes. */
  signingSecret?: string;
}

export const UPLOAD_URL_TTL_S = 600;

/** Absolute path of a key inside `root`; throws for anything that would escape it. */
export function localPath(root: string, key: string): string {
  assertValidKey(key);
  const base = resolve(root);
  const full = resolve(base, ...key.split("/"));
  if (!full.startsWith(base + sep)) throw new Error(`Invalid storage key: ${key}`);
  return full;
}

/** Writes atomically (temp file + rename), creating folders. */
export async function writeLocalFile(path: string, body: Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${randomUUID()}.tmp`;
  await writeFile(tmp, body);
  await rename(tmp, path);
}

async function listFiles(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true, recursive: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

/** Files on disk (dev and tests). Not for Vercel: its filesystem is read-only and per instance. */
export function createLocalStorage(config: LocalStorageConfig): Storage {
  const root = resolve(config.dir);
  return {
    driver: "local",
    publicUrl: (key) => {
      assertValidKey(key);
      return joinPublicUrl(config.publicUrl, key);
    },
    keyFromUrl: (url) => keyFromPublicUrl(config.publicUrl, url),
    async presignPut({ key, contentType, size, overwrite }) {
      if (!config.signingSecret) throw new Error("Local storage needs a signing secret to presign uploads.");
      assertValidKey(key);
      const exp = Math.floor(Date.now() / 1000) + UPLOAD_URL_TTL_S;
      const query = localUploadQuery(config.signingSecret, { key, contentType, size, overwrite, exp });
      return { url: `${joinPublicUrl(config.publicUrl, key)}?${query}`, headers: { "content-type": contentType } };
    },
    async put(key, body) {
      await writeLocalFile(localPath(root, key), body);
    },
    async head(key) {
      try {
        const s = await stat(localPath(root, key));
        return s.isFile() ? { size: s.size } : null;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },
    async copy(from, to) {
      const src = localPath(root, from);
      const dst = localPath(root, to);
      await mkdir(dirname(dst), { recursive: true });
      const tmp = `${dst}.${randomUUID()}.tmp`;
      try {
        await copyFile(src, tmp);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
        throw err;
      }
      await rename(tmp, dst);
      return true;
    },
    async deletePrefix(prefix) {
      assertPrefix(prefix);
      const dir = localPath(root, prefix.slice(0, -1));
      const files = (await listFiles(dir)).filter((f) => !relative(root, f).startsWith(".."));
      await rm(dir, { recursive: true, force: true });
      return files.length;
    },
    async check() {
      await mkdir(root, { recursive: true });
    },
  };
}
