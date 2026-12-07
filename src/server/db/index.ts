import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import { getEnv } from "../env";
import { applyLocalNeonEndpoint } from "./neon-local";
import * as schema from "./schema";

export type Db = NeonHttpDatabase<typeof schema>;

let cached: Db | undefined;

/**
 * Drizzle over Neon's HTTP driver (stateless, fits serverless; works through HTTPS proxies).
 * Multi-statement atomic work: use `db.batch([...])` (one HTTP transaction).
 */
export function getDb(): Db {
  if (!cached) {
    applyLocalNeonEndpoint();
    cached = drizzle({ client: neon(getEnv().DATABASE_URL), schema, casing: "snake_case" });
  }
  return cached;
}

export { schema };
