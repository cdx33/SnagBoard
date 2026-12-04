import { createHmac } from "node:crypto";
import { safeEqual } from "../auth/crypto";

/**
 * Signed upload URLs for the local driver (mirrors R2 presigned PUTs): the query carries expiry,
 * content type, exact size and overwrite flag, bound to the key by an HMAC.
 */

export interface LocalUploadGrant {
  key: string;
  contentType: string;
  size: number;
  overwrite: boolean;
  /** Expiry, seconds since epoch. */
  exp: number;
}

function payload(g: LocalUploadGrant): string {
  return ["v1", g.key, g.contentType, g.size, g.overwrite ? 1 : 0, g.exp].join("\n");
}

export function signLocalUpload(secret: string, g: LocalUploadGrant): string {
  return createHmac("sha256", secret).update(payload(g), "utf8").digest("base64url");
}

export function localUploadQuery(secret: string, g: LocalUploadGrant): string {
  const q = new URLSearchParams({
    exp: String(g.exp),
    ct: g.contentType,
    len: String(g.size),
    ow: g.overwrite ? "1" : "0",
    sig: signLocalUpload(secret, g),
  });
  return q.toString();
}

/** The grant when the query is a valid, unexpired signature for `key`, else null. */
export function verifyLocalUpload(secret: string, key: string, query: URLSearchParams, nowMs: number = Date.now()): LocalUploadGrant | null {
  const exp = Number(query.get("exp"));
  const size = Number(query.get("len"));
  const contentType = query.get("ct");
  const ow = query.get("ow");
  const sig = query.get("sig");
  if (!Number.isInteger(exp) || !Number.isInteger(size) || size < 0 || !contentType || (ow !== "0" && ow !== "1") || !sig) return null;
  const grant: LocalUploadGrant = { key, contentType, size, overwrite: ow === "1", exp };
  if (!safeEqual(sig, signLocalUpload(secret, grant))) return null;
  return exp * 1000 > nowMs ? grant : null;
}
