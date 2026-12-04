import "server-only";
import { readFile, stat } from "node:fs/promises";
import { ApiError } from "../http";
import { getLocalStorageConfig } from ".";
import { localPath, writeLocalFile } from "./local";
import { verifyLocalUpload } from "./local-signing";
import { isValidKey } from "./types";

const CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  json: "application/json",
  zip: "application/zip",
};

function requireLocal(key: string) {
  const config = getLocalStorageConfig();
  if (!config || !isValidKey(key)) throw new ApiError("not_found", "File not found.");
  return config;
}

/** GET for the local driver: the file with a content type from its extension (CORS open, like R2 public reads). */
export async function serveLocalFile(key: string): Promise<Response> {
  const config = requireLocal(key);
  let body: Buffer;
  try {
    body = await readFile(localPath(config.dir, key));
  } catch {
    throw new ApiError("not_found", "File not found.");
  }
  const ext = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": CONTENT_TYPES[ext] ?? "application/octet-stream",
      "cache-control": "no-cache",
      "access-control-allow-origin": "*",
    },
  });
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

/** Reads exactly `size` bytes (more → 413, fewer → 400), like a signed content-length. */
async function readExact(req: Request, size: number): Promise<Uint8Array> {
  const out = new Uint8Array(size);
  let total = 0;
  if (req.body) {
    const reader = req.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.byteLength > size) {
        await reader.cancel().catch(() => {});
        throw new ApiError("payload_too_large", "The file is larger than the signed size.");
      }
      out.set(value, total);
      total += value.byteLength;
    }
  }
  if (total !== size) throw new ApiError("bad_request", "The file size doesn't match the signed size.");
  return out;
}

/** PUT for the local driver: checks the signed grant (expiry, type, size, overwrite) and writes the file. */
export async function writeLocalUpload(req: Request, key: string): Promise<void> {
  const config = requireLocal(key);
  if (!config.signingSecret) throw new ApiError("not_found", "File not found.");
  const grant = verifyLocalUpload(config.signingSecret, key, new URL(req.url).searchParams);
  if (!grant) throw new ApiError("forbidden", "This upload link is invalid or has expired.");
  if (req.headers.get("content-type") !== grant.contentType) throw new ApiError("forbidden", "Content type doesn't match the upload link.");
  const path = localPath(config.dir, key);
  if (!grant.overwrite && (await exists(path))) throw new ApiError("precondition_failed", "A file with this name already exists.");
  await writeLocalFile(path, await readExact(req, grant.size));
}
