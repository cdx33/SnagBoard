import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { TEAM_COOKIE_MAX_AGE_S } from "@shared/constants";

/** Constant-time string compare (hash first so lengths never leak). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

const COOKIE_VERSION = "v1";

function hmac(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("base64url");
}

/** Team cookie value: `v1.<expiresAtSeconds>.<hmac>`. */
export function signTeamToken(secret: string, nowMs: number = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + TEAM_COOKIE_MAX_AGE_S;
  const payload = `${COOKIE_VERSION}.${exp}`;
  return `${payload}.${hmac(secret, payload)}`;
}

export function verifyTeamToken(secret: string, token: string | undefined, nowMs: number = Date.now()): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [version, expRaw, sig] = parts;
  if (version !== COOKIE_VERSION || !/^\d+$/.test(expRaw)) return false;
  if (!safeEqual(sig, hmac(secret, `${version}.${expRaw}`))) return false;
  return Number(expRaw) * 1000 > nowMs;
}
