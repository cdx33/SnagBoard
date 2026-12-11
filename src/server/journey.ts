import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Platform } from "@shared/constants";
import { statusOn } from "@shared/features";
import { deriveJourney } from "@/lib/journey/stages";
import { nextStep } from "@/lib/journey/next-step";
import type { JourneyInput, JourneyPayload, JourneyPlatformInput } from "@/lib/journey/types";
import { getDb } from "./db";
import { buildShots, issues, projectFeatures, screens, type Project } from "./db/schema";
import { loadStatsRows, statsFromRows, statsPlatforms, type StatsRows } from "./stats";
import { visibleScreen } from "./services/visible-screen";

/** Builds the journey's input from the database (SPEC §8.4); the rules themselves are pure (`src/lib/journey`). */


export async function loadJourneyInput(
  project: Project,
  opts: { isTeam: boolean; rows?: StatsRows },
): Promise<JourneyInput> {
  const db = getDb();
  const round = project.currentRound;
  const [rows, issueRows, shotRows, featureRows] = await Promise.all([
    opts.rows ?? loadStatsRows(project),
    db
      .select({
        id: issues.id,
        status: issues.status,
        platformState: issues.platformState,
        severity: issues.severity,
        severityConfirmedAt: issues.severityConfirmedAt,
        jiraKey: issues.jiraKey,
        proposalUrl: issues.proposalUrl,
        lastSentTo: issues.lastSentTo,
        createdAt: issues.createdAt,
      })
      .from(issues)
      .innerJoin(screens, eq(screens.id, issues.screenId))
      .where(and(eq(issues.projectId, project.id), isNull(issues.deletedAt), visibleScreen(), isNull(issues.duplicateOf))),
    round === 1
      ? Promise.resolve([] as { screenId: string; platform: Platform }[])
      : db
          .selectDistinct({ screenId: buildShots.screenId, platform: buildShots.platform })
          .from(buildShots)
          .innerJoin(screens, eq(screens.id, buildShots.screenId))
          .where(and(eq(screens.projectId, project.id), isNull(buildShots.deletedAt), sql`${buildShots.round} = ${round}`)),
    db.select({ platformState: projectFeatures.platformState }).from(projectFeatures).where(eq(projectFeatures.projectId, project.id)),
  ]);

  const platforms = statsPlatforms(project);
  const stats = statsFromRows(project, rows);
  const shotThisRound = new Set(shotRows.map((r) => `${r.screenId}:${r.platform}`));
  const handedOff = project.journey?.handedOff?.[String(round)] ?? null;
  // A mark covers the issues created before it, also in later rounds (they were handed off already).
  const marks = Object.entries(project.journey?.handedOff ?? {}).filter(([r]) => Number(r) <= round);
  const handedOffAt = marks.length > 0 ? Math.max(...marks.map(([, m]) => new Date(m.at).getTime())) : null;

  const openOn = (state: (typeof issueRows)[number]["platformState"]) => platforms.some((p) => state[p]?.status === "open");
  const live = issueRows.filter((i) => platforms.some((p) => i.platformState[p] !== undefined));
  const open = live.filter((i) => i.status !== "suggested" && openOn(i.platformState));
  const openP1P2 = open.filter((i) => i.severity !== "P3");

  const perPlatform: JourneyPlatformInput[] = platforms.map((p) => {
    // Screens with issues still open on p from earlier rounds (SPEC §8.4 round ≥ 2 screenshots).
    const carried = new Set(
      rows.issues
        .filter((i) => (i.duplicateOf ?? null) === null && i.status !== "suggested" && i.roundCreated < round)
        .filter((i) => i.platforms.some((x) => x.platform === p && x.status === "open"))
        .map((i) => i.screenId),
    );
    const hasShot = (s: StatsRows["screens"][number]) => (round === 1 ? s.shots[p] : shotThisRound.has(`${s.id}:${p}`));
    const required = round === 1 ? rows.screens : rows.screens.filter((s) => carried.has(s.id));
    const spot = round === 1 ? [] : rows.screens.filter((s) => !carried.has(s.id));
    const recheck = stats.recheck[p];
    return {
      platform: p,
      reviewed: rows.screens.filter((s) => s.reviewed[p]).length,
      firstUnreviewed: rows.screens.find((s) => !s.reviewed[p])?.key ?? null,
      required: required.length,
      requiredDone: required.filter(hasShot).length,
      firstMissing: required.find((s) => !hasShot(s))?.key ?? null,
      spot: spot.length,
      spotDone: spot.filter(hasShot).length,
      recheckTotal: recheck?.total ?? 0,
      recheckDone: recheck?.done ?? 0,
      recheckFirst: recheck?.pending[0]?.key ?? null,
    };
  });

  return {
    slug: project.slug,
    round,
    platforms: perPlatform,
    screens: rows.screens.length,
    importedAt: project.createdAt.toISOString(),
    firstPassDone: project.firstPassCompletedAt !== null,
    issues: {
      suggested: live.filter((i) => i.status === "suggested").length,
      open: open.length,
      openP1P2: openP1P2.length,
      unconfirmedP1P2: openP1P2.filter((i) => i.severityConfirmedAt === null).length,
      notHandedOff: open.filter(
        (i) => i.jiraKey === null && i.proposalUrl === null && i.lastSentTo === null && (handedOffAt === null || i.createdAt.getTime() > handedOffAt),
      ).length,
    },
    features: {
      detected: project.featureDetection !== null,
      count: featureRows.length,
      unmapped: project.featureDetection?.unmapped ?? null,
      notChecked: featureRows.filter((f) => platforms.some((p) => statusOn(f.platformState, p) === "not_checked")).length,
    },
    marks: {
      featuresSkipped: Boolean(project.journey?.featuresSkipped),
      featuresDone: Boolean(project.journey?.featuresDone),
      handedOff: handedOff !== null,
    },
    isTeam: opts.isTeam,
    readOnly: project.status === "archived",
  };
}

export async function getJourney(project: Project, opts: { isTeam: boolean; rows?: StatsRows }): Promise<JourneyPayload> {
  const input = await loadJourneyInput(project, opts);
  return { journey: deriveJourney(input), next: nextStep(input) };
}
