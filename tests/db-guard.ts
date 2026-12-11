/**
 * Test-database guard. Tests and e2e must only ever use a local Postgres (`TEST_DATABASE_URL`), never `DATABASE_URL`
 * (which can be the production database). Used by the Vitest setup and by `playwright.config.ts`.
 */
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

type Env = Record<string, string | undefined>;

function parse(name: string, value: string): URL {
  try {
    return new URL(value);
  } catch {
    throw new Error(`${name} is not a valid connection string.`);
  }
}

const sameDatabase = (a: URL, b: URL) => a.hostname === b.hostname && a.port === b.port && a.pathname === b.pathname;

/**
 * The URL tests may use, or `null` when none is set. Throws when it is the same database as `DATABASE_URL`, or is not on this
 * machine, or when the Neon HTTP shim (`NEON_LOCAL_HTTP_URL`) is missing or not local.
 */
export function testDatabaseUrl(env: Env, name = "TEST_DATABASE_URL"): string | null {
  const value = env[name];
  if (!value) return null;
  const test = parse(name, value);
  if (env.DATABASE_URL && sameDatabase(test, parse("DATABASE_URL", env.DATABASE_URL))) {
    throw new Error(`Refusing to run tests: ${name} is the same database as DATABASE_URL. Tests never use DATABASE_URL.`);
  }
  if (!LOOPBACK.has(test.hostname)) {
    throw new Error(`Refusing to run tests: ${name} must point at a local Postgres (localhost), not ${test.hostname}.`);
  }
  const shim = env.NEON_LOCAL_HTTP_URL;
  if (!shim || !LOOPBACK.has(parse("NEON_LOCAL_HTTP_URL", shim).hostname)) {
    throw new Error("Refusing to run tests: set NEON_LOCAL_HTTP_URL to the local shim (http://127.0.0.1:4444/sql); see scripts/local-db.sh.");
  }
  return value;
}
