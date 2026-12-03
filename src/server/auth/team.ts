import "server-only";
import { cookies } from "next/headers";
import { PASSCODE_HEADER, TEAM_COOKIE, TEAM_COOKIE_MAX_AGE_S } from "@shared/constants";
import { getEnv } from "../env";
import { ApiError } from "../http";
import { safeEqual, signTeamToken, verifyTeamToken } from "./crypto";
import { isUnlockBlocked, recordUnlockAttempt } from "./rate-limit";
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
    const ip = clientIp(req);
    if (await isUnlockBlocked(ip)) throw new ApiError("rate_limited", "Too many wrong passcodes. Try again in 10 minutes.");
    if (!isValidPasscode(header)) {
      await recordUnlockAttempt(ip, false);
      throw new ApiError("unauthorized", "Wrong passcode.");
    }
    return;
  }
  if (!(await getTeam())) throw new ApiError("unauthorized", "Team only. Unlock with the team passcode.");
  if (req.method !== "GET" && req.method !== "HEAD") assertSameOrigin(req);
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
