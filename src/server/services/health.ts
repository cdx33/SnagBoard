import "server-only";
import { list } from "@vercel/blob";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { getEnv } from "../env";

export async function checkDb(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1`);
    return true;
  } catch (err) {
    console.error("health: db check failed", err instanceof Error ? err.message : err);
    return false;
  }
}

export async function checkBlob(): Promise<boolean> {
  try {
    await list({ limit: 1, token: getEnv().BLOB_READ_WRITE_TOKEN });
    return true;
  } catch (err) {
    console.error("health: blob check failed", err instanceof Error ? err.message : err);
    return false;
  }
}
