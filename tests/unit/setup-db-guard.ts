import { testDatabaseUrl } from "../db-guard";

/**
 * Runs before every unit test file. `DATABASE_URL` may be the production database, so tests never use it:
 * - `TEST_DATABASE_URL` set → checked (local only, not the same database as `DATABASE_URL`) and used as `DATABASE_URL` for the test run.
 * - not set → `DATABASE_URL` is removed for the run, so the database tests skip instead of touching a real database.
 */
const url = testDatabaseUrl(process.env);
if (url) {
  process.env.DATABASE_URL = url;
} else {
  delete process.env.DATABASE_URL;
}
