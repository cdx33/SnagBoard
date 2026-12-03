import "server-only";
import { ApiError } from "../http";

/** Same-origin check for mutating requests (SPEC §2): Origin must match the request host. */
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) throw new ApiError("forbidden", "Cross-site request blocked.");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new ApiError("forbidden", "Cross-site request blocked.");
  }
  if (originHost !== host) throw new ApiError("forbidden", "Cross-site request blocked.");
}

/** Client IP for rate limiting (Vercel sets x-forwarded-for; first entry is the client). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}
