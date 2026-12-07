/**
 * Applies committed drizzle-kit migrations (./drizzle) over Neon's HTTP driver.
 * Safe to re-run: applied migrations are tracked in drizzle.__drizzle_migrations.
 * Runs on Vercel before `next build` (see "vercel-build").
 */
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { applyLocalNeonEndpoint } from "../src/server/db/neon-local";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is missing — cannot run migrations.");
    process.exit(1);
  }
  applyLocalNeonEndpoint();
  const db = drizzle({ client: neon(url) });
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations up to date.");
}

main().catch((err: unknown) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
