import "server-only";
import { and, count, eq, gt, lt, sql } from "drizzle-orm";
import { UNLOCK_RATE_LIMIT } from "@shared/constants";
import { getDb } from "../db";
import { authAttempts } from "../db/schema";

/**
 * SPEC §2: max 5 failed unlocks per IP per 10 minutes.
 *
 * Race-free: in one transaction (`db.batch`) a per-IP advisory lock is taken, the attempt is recorded
 * as a failure *before* the passcode is compared, and the failures are counted. Parallel guesses from
 * one IP therefore queue up and only the first five go through. A blocked try is removed again (it
 * compared nothing); a right passcode flips its row to `ok` afterwards.
 */
export async function beginUnlockAttempt(ip: string, now: Date = new Date()): Promise<{ id: string; blocked: boolean }> {
  const db = getDb();
  const since = new Date(now.getTime() - UNLOCK_RATE_LIMIT.windowMs);
  const [, inserted, counted] = await db.batch([
    db.execute(sql`select pg_advisory_xact_lock(hashtext(${`unlock:${ip}`}))`),
    db.insert(authAttempts).values({ ip, ok: false }).returning({ id: authAttempts.id }),
    db
      .select({ n: count() })
      .from(authAttempts)
      .where(and(eq(authAttempts.ip, ip), eq(authAttempts.ok, false), gt(authAttempts.createdAt, since))),
  ]);
  const id = inserted[0]!.id;
  // The count includes this attempt: blocked when it is beyond the allowed number.
  const blocked = (counted[0]?.n ?? 0) > UNLOCK_RATE_LIMIT.maxFailures;
  if (blocked) await db.delete(authAttempts).where(eq(authAttempts.id, id));
  return { id, blocked };
}

/** Marks an attempt as successful (it no longer counts as a failure) and trims old rows. */
export async function finishUnlockAttempt(id: string, ok: boolean): Promise<void> {
  const db = getDb();
  if (ok) await db.update(authAttempts).set({ ok: true }).where(eq(authAttempts.id, id));
  // Keep the table small: drop attempts older than a day.
  await db.delete(authAttempts).where(lt(authAttempts.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)));
}
