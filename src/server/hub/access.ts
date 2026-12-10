import "server-only";
import { and, eq, isNull, lt, ne, or, sql } from "drizzle-orm";
import { HUB_KEY_LENGTH, HUB_LAST_USED_EVERY_MS, HUB_RATE_LIMIT } from "@shared/claude-setup";
import { SLUG_ALPHABET } from "@shared/constants";
import { getDb } from "../db";
import { claudeHubs, projects, rateLimits, type Project } from "../db/schema";

/** Claude hub access (SPEC §9.3): key → project, rate limit, "last used". */

const keyPattern = new RegExp(`^[${SLUG_ALPHABET}]{${HUB_KEY_LENGTH},64}$`);

export type HubAccess = { ok: true; project: Project } | { ok: false; status: 404 } | { ok: false; status: 429; retryAfter: number };

/** Counts one request in this minute's window; true when it is over the limit. Old windows are trimmed now and then. */
export async function overRateLimit(bucket: string, limit: number, now: Date = new Date()): Promise<{ over: boolean; retryAfter: number }> {
  const windowStart = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  const db = getDb();
  const [row] = await db
    .insert(rateLimits)
    .values({ bucket, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.bucket, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  if (Math.random() < 0.02) await db.delete(rateLimits).where(lt(rateLimits.windowStart, new Date(now.getTime() - 10 * 60_000)));
  const retryAfter = Math.max(1, Math.ceil((windowStart.getTime() + 60_000 - now.getTime()) / 1000));
  return { over: (row?.count ?? 0) > limit, retryAfter };
}

/** Resolves a hub key. Unknown, disabled or malformed → 404 (reveals nothing). */
export async function resolveHub(key: string, now: Date = new Date()): Promise<HubAccess> {
  if (!keyPattern.test(key)) return { ok: false, status: 404 };
  const db = getDb();
  const [row] = await db
    .select({ project: projects, enabled: claudeHubs.enabled, lastUsedAt: claudeHubs.lastUsedAt })
    .from(claudeHubs)
    .innerJoin(projects, eq(projects.id, claudeHubs.projectId))
    .where(and(eq(claudeHubs.key, key), isNull(projects.deletedAt), ne(projects.status, "importing")))
    .limit(1);
  if (!row || !row.enabled) return { ok: false, status: 404 };
  const limit = await overRateLimit(`hub:${key}`, HUB_RATE_LIMIT, now);
  if (limit.over) return { ok: false, status: 429, retryAfter: limit.retryAfter };
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > HUB_LAST_USED_EVERY_MS) {
    // Doesn't touch updatedAt: "last used" must not change the hub's ETag.
    await db
      .update(claudeHubs)
      .set({ lastUsedAt: now, updatedAt: sql`${claudeHubs.updatedAt}` })
      .where(and(eq(claudeHubs.key, key), or(isNull(claudeHubs.lastUsedAt), lt(claudeHubs.lastUsedAt, new Date(now.getTime() - HUB_LAST_USED_EVERY_MS)))));
  }
  return { ok: true, project: row.project };
}
