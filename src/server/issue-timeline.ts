import "server-only";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import type { EventType } from "@shared/constants";
import { buildTimeline, type TimelineStep } from "@/lib/issues/timeline";
import { getDb } from "./db";
import { events, issues, type Project } from "./db/schema";
import { ApiError } from "./http";
import { roundAt, roundStarts } from "./stats";

/** One issue's progress (SPEC §6.2): its own events + project events that name it (sends, bulk Jira keys, bulk proposal links). */
export async function getIssueTimeline(project: Project, number: number): Promise<TimelineStep[]> {
  const db = getDb();
  const [issue] = await db
    .select({ id: issues.id, roundCreated: issues.roundCreated })
    .from(issues)
    .where(and(eq(issues.projectId, project.id), eq(issues.number, number), isNull(issues.deletedAt)))
    .limit(1);
  if (!issue) throw new ApiError("not_found", `Issue #${number} not found.`);
  const [starts, rows] = await Promise.all([
    roundStarts(project),
    db
      .select({ at: events.createdAt, by: events.by, type: events.type, data: events.data })
      .from(events)
      .where(
        and(
          eq(events.projectId, project.id),
          or(
            eq(events.issueId, issue.id),
            and(eq(events.type, "issues_sent"), sql`${events.data}->'numbers' @> ${JSON.stringify([number])}::jsonb`),
            and(eq(events.type, "jira_keys_set"), isNull(events.issueId), sql`${events.data}->'keys' ? ${String(number)}`),
            and(eq(events.type, "proposals_linked"), isNull(events.issueId), sql`${events.data}->'urls' ? ${String(number)}`),
          ),
        ),
      )
      .orderBy(asc(events.createdAt)),
  ]);
  return buildTimeline(
    { number, roundCreated: issue.roundCreated },
    rows.map((r) => ({ at: r.at.toISOString(), by: r.by, type: r.type as EventType, data: r.data ?? null, round: roundAt(starts, r.at) })),
  );
}
