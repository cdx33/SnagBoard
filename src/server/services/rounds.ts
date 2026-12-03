import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../db";
import { events, projects, type Project } from "../db/schema";
import { ApiError } from "../http";

/** Team-only project milestones: finish the first pass early, start a new round (SPEC §5). */

export interface MilestoneResult {
  currentRound: number;
  firstPassCompletedAt: string | null;
}

/** "Finish first pass now": sets `firstPassCompletedAt` once; a second call changes nothing. */
export async function finishFirstPass(project: Project, by: string | null): Promise<MilestoneResult> {
  const db = getDb();
  const [row] = await db
    .update(projects)
    .set({ firstPassCompletedAt: sql`now()`, version: sql`${projects.version} + 1` })
    .where(and(eq(projects.id, project.id), isNull(projects.firstPassCompletedAt)))
    .returning({ at: projects.firstPassCompletedAt });
  if (row) {
    await db.insert(events).values({ projectId: project.id, type: "first_pass_completed", by, data: { auto: false } });
  }
  return {
    currentRound: project.currentRound,
    firstPassCompletedAt: (row?.at ?? project.firstPassCompletedAt)?.toISOString() ?? null,
  };
}

/**
 * Starts the next round. `fromRound` is the round the caller saw: a double click (or a colleague who
 * started it first) gets a 409 instead of skipping a round.
 */
export async function startRound(project: Project, fromRound: number, by: string | null): Promise<MilestoneResult> {
  const db = getDb();
  const [row] = await db
    .update(projects)
    .set({ currentRound: sql`${projects.currentRound} + 1`, version: sql`${projects.version} + 1` })
    .where(and(eq(projects.id, project.id), eq(projects.currentRound, fromRound)))
    .returning({ currentRound: projects.currentRound, firstPassCompletedAt: projects.firstPassCompletedAt });
  if (!row) throw new ApiError("conflict", "A new round was already started — reload to see it.");
  await db.insert(events).values({ projectId: project.id, type: "round_started", by, data: { round: row.currentRound } });
  return { currentRound: row.currentRound, firstPassCompletedAt: row.firstPassCompletedAt?.toISOString() ?? null };
}
