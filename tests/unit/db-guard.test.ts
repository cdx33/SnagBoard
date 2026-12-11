import { describe, expect, it } from "vitest";
import { testDatabaseUrl } from "../db-guard";

const PROD = "postgresql://u:p@ep-x-pooler.eu-west-2.aws.neon.tech/neondb?sslmode=require";
const LOCAL = "postgres://snag:snag@localhost:5432/snag_unit";
const SHIM = "http://127.0.0.1:4444/sql";

describe("test database guard", () => {
  it("is null when no test database is set (DB tests are skipped)", () => {
    expect(testDatabaseUrl({ DATABASE_URL: PROD })).toBeNull();
  });
  it("accepts a local database with the local shim", () => {
    expect(testDatabaseUrl({ DATABASE_URL: PROD, TEST_DATABASE_URL: LOCAL, NEON_LOCAL_HTTP_URL: SHIM })).toBe(LOCAL);
  });
  it("refuses a test database that is DATABASE_URL", () => {
    expect(() => testDatabaseUrl({ DATABASE_URL: PROD, TEST_DATABASE_URL: PROD, NEON_LOCAL_HTTP_URL: SHIM })).toThrow(/same database/);
    expect(() => testDatabaseUrl({ DATABASE_URL: LOCAL, TEST_DATABASE_URL: LOCAL, NEON_LOCAL_HTTP_URL: SHIM })).toThrow(/same database/);
  });
  it("refuses a database that is not on this machine", () => {
    const other = "postgresql://u:p@ep-other.eu-west-2.aws.neon.tech/neondb";
    expect(() => testDatabaseUrl({ DATABASE_URL: PROD, TEST_DATABASE_URL: other, NEON_LOCAL_HTTP_URL: SHIM })).toThrow(/local Postgres/);
  });
  it("refuses a missing or remote shim", () => {
    expect(() => testDatabaseUrl({ DATABASE_URL: PROD, TEST_DATABASE_URL: LOCAL })).toThrow(/NEON_LOCAL_HTTP_URL/);
    expect(() => testDatabaseUrl({ TEST_DATABASE_URL: LOCAL, NEON_LOCAL_HTTP_URL: "https://x.example/sql" })).toThrow(/NEON_LOCAL_HTTP_URL/);
  });
});
