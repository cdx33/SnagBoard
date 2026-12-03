import "server-only";
import { and, count, eq, gt, lt } from "drizzle-orm";
import { UNLOCK_RATE_LIMIT } from "@shared/constants";
import { getDb } from "../db";
import { authAttempts } from "../db/schema";

/** SPEC §2: max 5 failed unlocks per IP per 10 minutes. */
export async function isUnlockBlocked(ip: string, now: Date = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - UNLOCK_RATE_LIMIT.windowMs);
  const [row] = await getDb()
    .select({ n: count() })
    .from(authAttempts)
    .where(and(eq(authAttempts.ip, ip), eq(authAttempts.ok, false), gt(authAttempts.createdAt, since)));
  return (row?.n ?? 0) >= UNLOCK_RATE_LIMIT.maxFailures;
}

export async function recordUnlockAttempt(ip: string, ok: boolean): Promise<void> {
  const db = getDb();
  await db.insert(authAttempts).values({ ip, ok });
  // Keep the table small: drop attempts older than a day.
  await db.delete(authAttempts).where(lt(authAttempts.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
}
