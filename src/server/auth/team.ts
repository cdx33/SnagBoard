import "server-only";
import { cookies } from "next/headers";
import { PASSCODE_HEADER, TEAM_COOKIE, TEAM_COOKIE_MAX_AGE_S } from "@shared/constants";
import { getEnv } from "../env";
import { ApiError } from "../http";
import { safeEqual, signTeamToken, verifyTeamToken } from "./crypto";
import { beginUnlockAttempt, finishUnlockAttempt } from "./rate-limit";
import { assertSameOrigin, clientIp } from "./request";

/** True when this browser has a valid team cookie (server components and route handlers). */
export async function getTeam(): Promise<boolean> {
  const token = (await cookies()).get(TEAM_COOKIE)?.value;
  return verifyTeamToken(getEnv().SESSION_SECRET, token);
}

export function isValidPasscode(passcode: string): boolean {
  return safeEqual(passcode, getEnv().TEAM_PASSCODE);
}

/**
 * Route guard for team-only actions. Accepts either the team cookie (browser; same-origin
 * enforced for mutations) or the `x-snag-passcode` header (API clients, no Origin needed).
 */
export async function requireTeam(req: Request): Promise<void> {
  const header = req.headers.get(PASSCODE_HEADER);
  if (header !== null) {
    const attempt = await beginUnlockAttempt(clientIp(req));
    if (attempt.blocked) throw new ApiError("rate_limited", "Too many wrong passcodes. Try again in 10 minutes.");
    const ok = isValidPasscode(header);
    await finishUnlockAttempt(attempt.id, ok);
    if (!ok) throw new ApiError("unauthorized", "Wrong passcode.");
    return;
  }
  if (!(await getTeam())) throw new ApiError("unauthorized", "Team only. Unlock with the team passcode.");
  if (req.method !== "GET" && req.method !== "HEAD") assertSameOrigin(req);
}

/** True when the request carries the write-API header (`x-snag-passcode`). */
export function hasPasscodeHeader(req: Request): boolean {
  return req.headers.get(PASSCODE_HEADER) !== null;
}

/**
 * Guard for writes any link holder may make *and* scripts may make with the passcode (SPEC §9 write
 * API): with the header the passcode must be right; without it the browser's same-origin rule applies.
 */
export async function requireWriter(req: Request): Promise<void> {
  if (hasPasscodeHeader(req)) await requireTeam(req);
  else assertSameOrigin(req);
}

export async function setTeamCookie(): Promise<void> {
  (await cookies()).set(TEAM_COOKIE, signTeamToken(getEnv().SESSION_SECRET), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: TEAM_COOKIE_MAX_AGE_S,
  });
}

export async function clearTeamCookie(): Promise<void> {
  (await cookies()).delete(TEAM_COOKIE);
}
