import "server-only";
import { and, desc, eq, lt } from "drizzle-orm";
import type { EventType } from "@shared/constants";
import type { ClaudeActivity } from "@/lib/claude/types";
import { getDb } from "./db";
import { events, issues, screens } from "./db/schema";

/** Dashboard "Recent activity" (SPEC §8 item 8): every project event, newest first, paged by time. */
export async function listProjectActivity(
  projectId: string,
  opts: { limit: number; before?: Date | null },
): Promise<{ list: ClaudeActivity[]; more: boolean }> {
  const rows = await getDb()
    .select({
      at: events.createdAt,
      by: events.by,
      type: events.type,
      data: events.data,
      issue: issues.number,
      screenKey: screens.key,
      screenName: screens.displayName,
    })
    .from(events)
    .leftJoin(issues, eq(issues.id, events.issueId))
    .leftJoin(screens, eq(screens.id, events.screenId))
    .where(and(eq(events.projectId, projectId), opts.before ? lt(events.createdAt, opts.before) : undefined))
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(opts.limit + 1);
  return {
    more: rows.length > opts.limit,
    list: rows.slice(0, opts.limit).map((r) => ({
      at: r.at.toISOString(),
      by: r.by,
      type: r.type as EventType,
      data: r.data ?? null,
      issue: r.issue,
      screenKey: r.screenKey,
      screenName: r.screenName,
    })),
  };
}
