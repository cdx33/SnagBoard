import { describe, expect, it } from "vitest";
import { formatEnvProblems, parseEnv, parseStorageEnv } from "@/server/env-schema";

const valid = {
  DATABASE_URL: "postgresql://u:p@ep-x-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require",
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
        ["DATABASE_URL", "SESSION_SECRET", "TEAM_PASSCODE"].sort(),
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

  it("does not need any storage vars in dev and tests (local driver)", () => {
    for (const NODE_ENV of [undefined, "development", "test"]) {
      const r = parseEnv({ ...valid, NODE_ENV });
      expect(r.ok && r.env.STORAGE_DRIVER).toBe("local");
    }
  });
});

const r2 = {
  R2_ACCOUNT_ID: "acc",
  R2_ACCESS_KEY_ID: "key",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "snagboard",
  R2_PUBLIC_URL: "https://pub-abc.r2.dev",
};

describe("storage env", () => {
  it("defaults to r2 in production and lists every missing R2 var", () => {
    const r = parseEnv({ ...valid, NODE_ENV: "production" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problems.map((p) => p.name)).toEqual(["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL"]);
      expect(formatEnvProblems(r.problems)).toContain("needed for R2 file storage");
    }
    const ok = parseEnv({ ...valid, ...r2, NODE_ENV: "production" });
    expect(ok.ok && ok.env.STORAGE_DRIVER).toBe("r2");
  });

  it("lets STORAGE_DRIVER override the default", () => {
    expect(parseEnv({ ...valid, NODE_ENV: "production", STORAGE_DRIVER: "local" }).ok).toBe(true);
    expect(parseEnv({ ...valid, STORAGE_DRIVER: "r2" }).ok).toBe(false);
    const bad = parseEnv({ ...valid, STORAGE_DRIVER: "blob" });
    expect(!bad.ok && bad.problems[0]?.name).toBe("STORAGE_DRIVER");
  });

  it("refuses the local driver on Vercel and an http R2_PUBLIC_URL", () => {
    const vercel = parseEnv({ ...valid, VERCEL: "1", STORAGE_DRIVER: "local" });
    expect(!vercel.ok && vercel.problems[0]?.name).toBe("STORAGE_DRIVER");
    const http = parseEnv({ ...valid, ...r2, R2_PUBLIC_URL: "http://pub-abc.r2.dev", NODE_ENV: "production" });
    expect(!http.ok && http.problems[0]?.name).toBe("R2_PUBLIC_URL");
  });

  it("accepts an optional R2_JURISDICTION (eu | fedramp)", () => {
    const none = parseEnv({ ...valid, ...r2, NODE_ENV: "production", R2_JURISDICTION: "" });
    expect(none.ok && none.env.R2_JURISDICTION).toBeUndefined();
    const eu = parseEnv({ ...valid, ...r2, NODE_ENV: "production", R2_JURISDICTION: " EU " });
    expect(eu.ok && eu.env.R2_JURISDICTION).toBe("eu");
    const bad = parseEnv({ ...valid, ...r2, NODE_ENV: "production", R2_JURISDICTION: "us" });
    expect(!bad.ok && bad.problems[0]?.name).toBe("R2_JURISDICTION");
  });

  it("parses storage on its own for the packager", () => {
    expect(parseStorageEnv({}, "r2").ok).toBe(false);
    const local = parseStorageEnv({ STORAGE_DRIVER: "local" }, "r2");
    expect(local.ok && local.env.STORAGE_DRIVER).toBe("local");
  });
});
