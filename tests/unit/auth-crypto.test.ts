import { describe, expect, it } from "vitest";
import { TEAM_COOKIE_MAX_AGE_S } from "@shared/constants";
import { safeEqual, signTeamToken, verifyTeamToken } from "@/server/auth/crypto";

const secret = "s".repeat(40);

describe("safeEqual", () => {
  it("compares strings of any length", () => {
    expect(safeEqual("letmein", "letmein")).toBe(true);
    expect(safeEqual("letmein", "letmeim")).toBe(false);
    expect(safeEqual("short", "a much longer passcode")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
});

describe("team cookie", () => {
  const now = Date.UTC(2026, 11, 3, 12, 0, 0);

  it("signs and verifies", () => {
    const token = signTeamToken(secret, now);
    expect(token).toMatch(/^v1\.\d+\.[A-Za-z0-9_-]+$/);
    expect(verifyTeamToken(secret, token, now)).toBe(true);
  });

  it("expires after 30 days", () => {
    const token = signTeamToken(secret, now);
    expect(verifyTeamToken(secret, token, now + (TEAM_COOKIE_MAX_AGE_S - 60) * 1000)).toBe(true);
    expect(verifyTeamToken(secret, token, now + (TEAM_COOKIE_MAX_AGE_S + 1) * 1000)).toBe(false);
  });

  it("rejects tampering, another secret and garbage", () => {
    const token = signTeamToken(secret, now);
    const [v, exp, sig] = token.split(".");
    expect(verifyTeamToken(secret, `${v}.${Number(exp) + 999999}.${sig}`, now)).toBe(false);
    expect(verifyTeamToken("t".repeat(40), token, now)).toBe(false);
    expect(verifyTeamToken(secret, undefined, now)).toBe(false);
    expect(verifyTeamToken(secret, "", now)).toBe(false);
    expect(verifyTeamToken(secret, "v2.1.x", now)).toBe(false);
    expect(verifyTeamToken(secret, "v1.abc.x", now)).toBe(false);
  });
});
