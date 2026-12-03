import { describe, expect, it } from "vitest";
import { formatEnvProblems, parseEnv } from "@/server/env-schema";

const valid = {
  DATABASE_URL: "postgresql://u:p@ep-x-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require",
  BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_abc_def",
  TEAM_PASSCODE: "letmein",
  SESSION_SECRET: "x".repeat(32),
};

describe("env schema", () => {
  it("accepts the required vars and applies defaults", () => {
    const r = parseEnv(valid);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.env.NEXT_PUBLIC_APP_NAME).toBe("Snagboard");
      expect(r.env.NEXT_PUBLIC_JIRA_BASE_URL).toBeUndefined();
      expect(r.env.FIGMA_TOKEN).toBeUndefined();
    }
  });

  it("lists every missing var by name", () => {
    const r = parseEnv({});
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problems.map((p) => p.name).sort()).toEqual(
        ["BLOB_READ_WRITE_TOKEN", "DATABASE_URL", "SESSION_SECRET", "TEAM_PASSCODE"].sort(),
      );
      expect(formatEnvProblems(r.problems)).toContain("- DATABASE_URL is missing");
    }
  });

  it("treats empty strings as missing", () => {
    const r = parseEnv({ ...valid, TEAM_PASSCODE: "  " });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems).toEqual([{ name: "TEAM_PASSCODE", message: "is missing" }]);
  });

  it("rejects a short SESSION_SECRET and a bad Jira URL, without echoing values", () => {
    const r = parseEnv({ ...valid, SESSION_SECRET: "short-secret", NEXT_PUBLIC_JIRA_BASE_URL: "not a url" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const text = formatEnvProblems(r.problems);
      expect(text).toContain("SESSION_SECRET must be at least 32 characters");
      expect(text).toContain("NEXT_PUBLIC_JIRA_BASE_URL");
      expect(text).not.toContain("short-secret");
    }
  });

  it("rejects a non-postgres DATABASE_URL", () => {
    const r = parseEnv({ ...valid, DATABASE_URL: "mysql://x" });
    expect(r.ok).toBe(false);
  });
});
