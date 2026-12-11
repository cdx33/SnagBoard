import "server-only";
import { and, count, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { customAlphabet } from "nanoid";
import { HUB_KEY_LENGTH, SETUP_STEPS, type SetupStep } from "@shared/claude-setup";
import { SLUG_ALPHABET } from "@shared/constants";
import { isBaselineStale, type ClaudeHubState } from "@/lib/claude-setup/types";
import { hubUrl } from "@/lib/hub/format";
import { getDb } from "../db";
import { claudeHubs, issues, type ClaudeHubRow, type Project } from "../db/schema";
import { ApiError } from "../http";
import { orderedPlatforms } from "./steps";

/** Set up Claude project (SPEC §8.7) and the Claude key (SPEC §9.3). One `claude_hubs` row per project, made on first use. */

export const newHubKey = customAlphabet(SLUG_ALPHABET, HUB_KEY_LENGTH);

export const hubIndexUrl = (appUrl: string, key: string) => `${appUrl}/c/${key}/index.md`;

/**
 * B17: the hub issue-page link for Fix in Cursor tasks — only for the team (the key is team-only) while the hub is on.
 */
export async function hubIssueLinker(project: Pick<Project, "id">, appUrl: string, isTeam: boolean): Promise<((n: number) => string) | null> {
  if (!isTeam) return null;
  const hub = await getHubRow(project.id);
  const key = hub?.enabled ? hub.key : null;
  return key ? (n) => hubUrl({ appUrl, key }, `issue/${n}`) : null;
}

export async function getHubRow(projectId: string): Promise<ClaudeHubRow | null> {
  const [row] = await getDb().select().from(claudeHubs).where(eq(claudeHubs.projectId, projectId)).limit(1);
  return row ?? null;
}

async function ensureRow(projectId: string): Promise<ClaudeHubRow> {
  const db = getDb();
  await db.insert(claudeHubs).values({ projectId }).onConflictDoNothing();
  return (await getHubRow(projectId))!;
}

/** Issues created since the baseline that count (not suggested, deleted or duplicates). */
async function countNewSince(projectId: string, lastIssueNumber: number): Promise<number> {
  const [row] = await getDb()
    .select({ n: count() })
    .from(issues)
    .where(
      and(
        eq(issues.projectId, projectId),
        gt(issues.number, lastIssueNumber),
        isNull(issues.deletedAt),
        isNull(issues.duplicateOf),
        ne(issues.status, "suggested"),
      ),
    );
  return row?.n ?? 0;
}

export async function getClaudeHubState(project: Project, opts: { appUrl: string; isTeam: boolean }): Promise<ClaudeHubState> {
  const row = await getHubRow(project.id);
  const baseline = row?.baseline ?? null;
  const newSinceBaseline = baseline ? await countNewSince(project.id, baseline.lastIssueNumber) : 0;
  return {
    isTeam: opts.isTeam,
    project: { name: project.name, slug: project.slug, round: project.currentRound, platforms: orderedPlatforms(project.platforms) },
    enabled: row?.enabled ?? false,
    url: opts.isTeam && row?.key ? hubIndexUrl(opts.appUrl, row.key) : null,
    keyCreatedAt: row?.keyCreatedAt?.toISOString() ?? null,
    lastUsedAt: row?.lastUsedAt?.toISOString() ?? null,
    steps: row?.setup.steps ?? {},
    baseline,
    newSinceBaseline,
    stale: isBaselineStale(baseline, newSinceBaseline, project.currentRound),
  };
}

export type HubAction = "enable" | "disable" | "rotate";

/**
 * Team: enable (makes a key on first use, keeps it after), disable (the key stops working at once), rotate (new key,
 * the old one stops working; the hub stays enabled if it was).
 */
export async function setHubAccess(project: Project, action: HubAction): Promise<void> {
  if (project.status === "archived" && action !== "disable") throw new ApiError("conflict", "This project is archived. Restore it first.");
  const row = await ensureRow(project.id);
  const db = getDb();
  const now = new Date();
  const fresh = { key: newHubKey(), keyCreatedAt: now };
  switch (action) {
    case "enable":
      await db
        .update(claudeHubs)
        .set({ enabled: true, ...(row.key ? {} : fresh) })
        .where(eq(claudeHubs.projectId, project.id));
      return;
    case "disable":
      await db.update(claudeHubs).set({ enabled: false }).where(eq(claudeHubs.projectId, project.id));
      return;
    case "rotate":
      await db
        .update(claudeHubs)
        .set({ ...fresh, lastUsedAt: null })
        .where(eq(claudeHubs.projectId, project.id));
      return;
  }
}

/** Ticks or unticks one wizard step (any link holder). */
export async function setSetupStep(project: Project, step: SetupStep, done: boolean, by: string): Promise<void> {
  if (!SETUP_STEPS.includes(step)) throw new ApiError("bad_request", "Unknown step.");
  await ensureRow(project.id);
  const value = done ? sql`jsonb_set(${claudeHubs.setup}, ${`{steps,${step}}`}::text[], ${JSON.stringify({ by, at: new Date().toISOString() })}::jsonb, true)` : sql`${claudeHubs.setup} #- ${`{steps,${step}}`}::text[]`;
  await getDb().update(claudeHubs).set({ setup: value }).where(eq(claudeHubs.projectId, project.id));
}

/** Records a Project baseline ZIP (SPEC §9.2): when, by whom, the round and the newest issue number it knows. */
export async function recordBaseline(project: Project, at: Date, by: string | null): Promise<void> {
  if (project.status === "archived") return;
  await ensureRow(project.id);
  const [last] = await getDb()
    .select({ n: sql<number | null>`max(${issues.number})` })
    .from(issues)
    .where(eq(issues.projectId, project.id));
  await getDb()
    .update(claudeHubs)
    .set({ baseline: { at: at.toISOString(), by, round: project.currentRound, lastIssueNumber: Number(last?.n ?? 0) } })
    .where(eq(claudeHubs.projectId, project.id));
}
