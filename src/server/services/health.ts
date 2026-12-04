import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { getStorage } from "../storage";

export async function checkDb(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1`);
    return true;
  } catch (err) {
    console.error("health: db check failed", err instanceof Error ? err.message : err);
    return false;
  }
}

export async function checkStorage(): Promise<boolean> {
  try {
    await getStorage().check();
    return true;
  } catch (err) {
    console.error("health: storage check failed", err instanceof Error ? err.message : err);
    return false;
  }
}
