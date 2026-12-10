import "server-only";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { SUGGESTIONS_FORMAT, parseSuggestions, type Suggestion } from "@shared/suggestions-schema";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { stateFor } from "@/lib/issues/platforms";
import { geometryProblem } from "@/lib/issues/schemas";
import type { IssueDto } from "@/lib/issues/types";
import { getDb } from "../db";
import { events, issues, projects, screens, type Project } from "../db/schema";
import { ApiError } from "../http";
import { syncHasIssues } from "./features";
import { listIssuesByIds } from "./issues";
import { listStepScreens } from "./steps";
import { remeasureLater } from "../visual-facts";

/** Claude suggestions (SPEC §5, §9; format in docs/PACKAGE-FORMAT.md §3). They are created as `suggested` / `claude`. */

export const SUGGESTION_AUTHOR = "Claude";

/** One pasted suggestion after checking it against the project: what the preview table shows. */
export interface SuggestionPreviewRow {
  index: number;
  ok: boolean;
  /** Why it will be skipped (null when `ok`). */
  error: string | null;
  screenKey: string | null;
  screenName: string | null;
  target: Suggestion["target"] | null;
  shape: Suggestion["shape"] | null;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  elementName: string | null;
  body: string | null;
  severity: Suggestion["severity"] | null;
  platforms: Platform[] | null;
}

interface PlannedSuggestion {
  suggestion: Suggestion;
  screenId: string;
  buildShotId: string | null;
  platforms: Platform[];
}

/** SPEC §9: the platforms a suggestion goes on, or an error message. */
export function suggestionPlatforms(
  enabled: readonly Platform[],
  wanted: Suggestion["platform"],
  target: Suggestion["target"],
): Platform[] | string {
  if (wanted === "both") {
    if (target === "build") return "A build suggestion sits on one platform's build shot: use \"ios\" or \"android\".";
    return [...enabled];
  }
  if (wanted) return enabled.includes(wanted) ? [wanted] : `This project doesn't check ${PLATFORM_LABEL[wanted]}.`;
  if (enabled.length === 1) return [enabled[0]];
  if (target === "design") return [...enabled];
  return "Say which platform's build shot: add \"platform\": \"ios\" or \"android\".";
}

export interface SuggestionPlan {
  rows: SuggestionPreviewRow[];
  planned: PlannedSuggestion[];
}

/**
 * Checks a parsed paste against the project without writing anything: unknown screen keys, a build
 * target on a screen without a build shot and boxes outside the image are listed as errors and
 * skipped, never guessed (SPEC §9).
 */
export async function planSuggestions(project: Project, input: unknown): Promise<SuggestionPlan> {
  const parsed = parseSuggestions(input);
  if (!parsed.ok) throw new ApiError("bad_request", parsed.error);
  if (parsed.project !== project.slug) {
    throw new ApiError("unprocessable", `These suggestions are for project "${parsed.project}", not this one ("${project.slug}").`);
  }
  const screenByKey = new Map((await listStepScreens(project.id)).map((s) => [s.key, s]));
  const planned: PlannedSuggestion[] = [];
  const rows = parsed.rows.map((row): SuggestionPreviewRow => {
    const s = row.suggestion;
    const base: SuggestionPreviewRow = {
      index: row.index,
      ok: false,
      error: row.error,
      screenKey: s?.screenKey ?? null,
      screenName: null,
      target: s?.target ?? null,
      shape: s?.shape ?? null,
      x: s?.x ?? null,
      y: s?.y ?? null,
      w: s?.shape === "box" ? s.w : null,
      h: s?.shape === "box" ? s.h : null,
      elementName: s?.elementName ?? null,
      body: s?.body ?? null,
      severity: s?.severity ?? null,
      platforms: null,
    };
    if (!s) return base;
    const screen = screenByKey.get(s.screenKey);
    if (!screen) return { ...base, error: `Screen ${s.screenKey} isn't in this project.` };
    const named = { ...base, screenName: screen.displayName };
    const platforms = suggestionPlatforms(project.platforms, s.platform, s.target);
    if (typeof platforms === "string") return { ...named, error: platforms };
    const withPlatforms = { ...named, platforms };
    const shot = s.target === "build" ? screen.buildShots[platforms[0]] : null;
    if (s.target === "build" && !shot) {
      return { ...withPlatforms, error: `${screen.displayName} has no ${PLATFORM_LABEL[platforms[0]]} build shot yet, so a build suggestion can't be placed.` };
    }
    const problem = geometryProblem(s.shape, { x: s.x, y: s.y, w: s.shape === "box" ? s.w : null, h: s.shape === "box" ? s.h : null });
    if (problem) return { ...withPlatforms, error: problem };
    planned.push({ suggestion: s, screenId: screen.id, buildShotId: shot?.id ?? null, platforms });
    return { ...withPlatforms, ok: true, error: null };
  });
  return { rows, planned };
}

/**
 * Creates the planned suggestions as `suggested` issues with consecutive numbers. One statement bumps
 * `projects.last_issue_number` by N and inserts N rows (Neon HTTP has no interactive transactions),
 * so numbers stay unique and are never reused (SPEC §4).
 */
/** `extra`: added to every event's data (Paste from Claude: `source`, `batch`, `note`). */
export async function addSuggestions(project: Project, plan: SuggestionPlan, by: string | null, extra: Record<string, unknown> = {}): Promise<IssueDto[]> {
  const { planned } = plan;
  if (planned.length === 0) return [];
  const payload = JSON.stringify(
    planned.map((p) => ({
      screen_id: p.screenId,
      build_shot_id: p.buildShotId,
      target: p.suggestion.target,
      shape: p.suggestion.shape,
      x: p.suggestion.x,
      y: p.suggestion.y,
      w: p.suggestion.shape === "box" ? p.suggestion.w : null,
      h: p.suggestion.shape === "box" ? p.suggestion.h : null,
      element_name: p.suggestion.elementName,
      body: p.suggestion.body,
      severity: p.suggestion.severity,
      platform_state: stateFor(p.platforms, "suggested"),
      type: p.suggestion.type ?? null,
    })),
  );
  const n = planned.length;
  const result = await getDb().execute<{ id: string; number: number; screen_id: string }>(sql`
    with bump as (
      update ${projects} set last_issue_number = last_issue_number + ${n}::int
      where id = ${project.id}
      returning last_issue_number - ${n}::int as base
    )
    insert into ${issues}
      (project_id, screen_id, number, target, build_shot_id, shape, x, y, w, h,
       element_name, body, severity, status, platform_state, source, round_created, author_name, type)
    select
      ${project.id}::text, e.item->>'screen_id', (bump.base + e.ord)::int,
      (e.item->>'target')::issue_target, e.item->>'build_shot_id', (e.item->>'shape')::issue_shape,
      (e.item->>'x')::double precision, (e.item->>'y')::double precision,
      (e.item->>'w')::double precision, (e.item->>'h')::double precision,
      e.item->>'element_name', e.item->>'body', (e.item->>'severity')::severity,
      'suggested'::issue_status, e.item->'platform_state', 'claude'::issue_source, ${project.currentRound}::int, ${SUGGESTION_AUTHOR}::text,
      (e.item->>'type')::issue_type
    from bump, jsonb_array_elements(${payload}::jsonb) with ordinality as e(item, ord)
    returning id, number, screen_id`);
  if (result.rows.length !== n) throw new ApiError("internal", "Couldn't save the suggestions. Try again.");
  const created = result.rows.map((r) => ({ id: r.id, number: Number(r.number), screenId: r.screen_id }));

  const db = getDb();
  await db.insert(events).values([
    ...created.map((c) => ({
      projectId: project.id,
      issueId: c.id,
      screenId: c.screenId,
      type: "issue_created" as const,
      by,
      data: { number: c.number, source: "claude", ...extra },
    })),
    {
      projectId: project.id,
      type: "suggestions_imported" as const,
      by,
      data: { count: n, skipped: plan.rows.length - n, numbers: created.map((c) => c.number).sort((a, b) => a - b), format: SUGGESTIONS_FORMAT, ...extra },
    },
  ]);
  const list = await listIssuesByIds(created.map((c) => c.id));
  remeasureLater(list.filter((i) => i.target === "build").map((i) => i.id));
  return list;
}

async function requireScreenId(project: Project, screenKey: string): Promise<string> {
  const [screen] = await getDb()
    .select({ id: screens.id })
    .from(screens)
    .where(and(eq(screens.projectId, project.id), eq(screens.key, screenKey), isNull(screens.deletedAt)))
    .limit(1);
  if (!screen) throw new ApiError("not_found", "Screen not found.");
  return screen.id;
}

export type BulkDecision = "accept" | "reject";

/** Sets every platform's status in `platform_state` (bulk suggestion decisions skip `version`). */
function allStatuses(status: "open" | "suggested") {
  return sql<PlatformStateJson>`(select coalesce(jsonb_object_agg(x.key, x.value || jsonb_build_object('status', ${status}::text)), '{}'::jsonb) from jsonb_each(${issues.platformState}) as x)`;
}
type PlatformStateJson = typeof issues.$inferSelect.platformState;

/**
 * "Accept all" / "Reject all" on one screen (team, SPEC §2): every suggested issue of the screen
 * becomes open, or is soft-deleted (= rejected, SPEC §5). One event per issue. Returns the numbers.
 */
export async function decideSuggestionsOnScreen(
  project: Project,
  screenKey: string,
  decision: BulkDecision,
  by: string | null,
): Promise<number[]> {
  const db = getDb();
  const screenId = await requireScreenId(project, screenKey);
  const where = and(eq(issues.projectId, project.id), eq(issues.screenId, screenId), eq(issues.status, "suggested"), isNull(issues.deletedAt));
  const rows = await db
    .update(issues)
    .set(
      decision === "accept"
        ? { status: "open", platformState: allStatuses("open"), version: sql`${issues.version} + 1` }
        : { deletedAt: new Date(), version: sql`${issues.version} + 1` },
    )
    .where(where)
    .returning({ id: issues.id, number: issues.number, featureId: issues.featureId });
  if (decision === "accept") await syncHasIssues(project.id, rows.map((r) => r.featureId), by ?? "api");
  if (rows.length > 0) {
    await db.insert(events).values(
      rows.map((r) => ({
        projectId: project.id,
        issueId: r.id,
        screenId,
        type: decision === "accept" ? ("status_changed" as const) : ("issue_deleted" as const),
        by,
        data: decision === "accept" ? { from: "suggested", to: "open", bulk: true } : { rejected: true, bulk: true },
      })),
    );
  }
  return rows.map((r) => r.number).sort((a, b) => a - b);
}

/**
 * Undo of a bulk decision (the 8 s toast): only issues that are still exactly as the bulk action left
 * them go back to `suggested` (accepted ones still open; rejected ones still deleted and suggested).
 */
export async function undoSuggestionsOnScreen(
  project: Project,
  screenKey: string,
  decision: BulkDecision,
  numbers: number[],
  by: string | null,
): Promise<number[]> {
  if (numbers.length === 0) return [];
  const db = getDb();
  const screenId = await requireScreenId(project, screenKey);
  const base = and(eq(issues.projectId, project.id), eq(issues.screenId, screenId), eq(issues.source, "claude"), inArray(issues.number, numbers));
  const rows =
    decision === "accept"
      ? await db
          .update(issues)
          .set({ status: "suggested", platformState: allStatuses("suggested"), version: sql`${issues.version} + 1` })
          .where(and(base, eq(issues.status, "open"), isNull(issues.deletedAt)))
          .returning({ id: issues.id, number: issues.number })
      : await db
          .update(issues)
          .set({ deletedAt: null, version: sql`${issues.version} + 1` })
          .where(and(base, eq(issues.status, "suggested"), isNotNull(issues.deletedAt)))
          .returning({ id: issues.id, number: issues.number });
  if (rows.length > 0) {
    await db.insert(events).values(
      rows.map((r) => ({
        projectId: project.id,
        issueId: r.id,
        screenId,
        type: decision === "accept" ? ("status_changed" as const) : ("issue_restored" as const),
        by,
        data: decision === "accept" ? { from: "open", to: "suggested", undo: true } : { undo: true },
      })),
    );
  }
  return rows.map((r) => r.number).sort((a, b) => a - b);
}
