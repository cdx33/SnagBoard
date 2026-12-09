import "server-only";
import { eq, sql } from "drizzle-orm";
import type { JourneyMarkKind } from "@/lib/journey/types";
import { getDb } from "../db";
import { events, projects, type JourneyMarks, type Project } from "../db/schema";
import { ApiError } from "../http";

/**
 * The journey's hand-set marks (SPEC §4 `projects.journey`, §8.4): Skip / Mark done on Features, Mark handed off for the
 * current round. Link holders; each set or undo logs `journey_marked`. One statement each, so two clicks can't clash.
 */
export async function markJourney(project: Project, mark: JourneyMarkKind, undo: boolean, by: string | null): Promise<JourneyMarks> {
  if (!by) throw new ApiError("unprocessable", "Set your name first.");
  const value = JSON.stringify({ by, at: new Date().toISOString() });
  const round = String(project.currentRound);
  const base = sql`coalesce(${projects.journey}, '{}'::jsonb)`;
  const key = mark === "features_skipped" ? "featuresSkipped" : "featuresDone";
  const next =
    mark === "handed_off"
      ? undo
        ? sql`${base} || jsonb_build_object('handedOff', coalesce(${base}->'handedOff', '{}'::jsonb) - ${round}::text)`
        : sql`${base} || jsonb_build_object('handedOff', coalesce(${base}->'handedOff', '{}'::jsonb) || jsonb_build_object(${round}::text, ${value}::jsonb))`
      : undo
        ? sql`${base} - ${key}::text`
        : sql`${base} || jsonb_build_object(${key}::text, ${value}::jsonb)`;
  const [row] = await getDb().update(projects).set({ journey: next }).where(eq(projects.id, project.id)).returning({ journey: projects.journey });
  await getDb()
    .insert(events)
    .values({ projectId: project.id, type: "journey_marked", by, data: { mark, round: project.currentRound, ...(undo ? { undo: true } : {}) } });
  return row?.journey ?? {};
}
