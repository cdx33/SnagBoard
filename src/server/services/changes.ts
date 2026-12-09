import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { parseChanges, type ChangeField } from "@shared/changes-schema";
import { SUGGESTIONS_FORMAT } from "@shared/suggestions-schema";
import { canTransition, type EventType, type IssueStatus, type Platform } from "@shared/constants";
import { planChangeRows, valueText, FIELD_LABEL, type ChangeIssueFacts, type NewRowPreview, type PlannedChange } from "@/lib/changes/plan";
import type { ChangesApplied, ChangesPreview, ChangesUndone } from "@/lib/changes/types";
import { deriveStateStatus, setPlatformStatus, type PlatformState } from "@/lib/issues/platforms";
import { snagId } from "@/lib/exports/format";
import { getDb } from "../db";
import { events, issues, screens, type Project } from "../db/schema";
import { ApiError } from "../http";
import { syncHasIssues } from "./features";
import { duplicateFacts } from "./issues";
import { addSuggestions, planSuggestions, type SuggestionPlan } from "./suggestions";

/** Paste from Claude — `snag-changes@1` (SPEC §9, PACKAGE-FORMAT §6): preview, all-or-nothing apply, one Undo per batch. */

interface IssueFacts extends ChangeIssueFacts {
  id: string;
  screenId: string;
  featureId: string | null;
}

async function loadFacts(project: Project, numbers: readonly number[]): Promise<Map<number, IssueFacts>> {
  if (numbers.length === 0) return new Map();
  const db = getDb();
  const [rows, withDupes] = await Promise.all([
    db
      .select({
        id: issues.id,
        number: issues.number,
        version: issues.version,
        status: issues.status,
        platformState: issues.platformState,
        severity: issues.severity,
        type: issues.type,
        assignee: issues.assignee,
        duplicateOf: issues.duplicateOf,
        jiraKey: issues.jiraKey,
        screenId: issues.screenId,
        featureId: issues.featureId,
        deletedAt: issues.deletedAt,
        screenDeleted: screens.deletedAt,
      })
      .from(issues)
      .innerJoin(screens, eq(screens.id, issues.screenId))
      .where(and(eq(issues.projectId, project.id), inArray(issues.number, [...numbers]))),
    db
      .selectDistinct({ number: issues.duplicateOf })
      .from(issues)
      .where(and(eq(issues.projectId, project.id), isNull(issues.deletedAt), inArray(issues.duplicateOf, [...numbers]))),
  ]);
  const dupes = new Set(withDupes.map((r) => r.number));
  return new Map(
    rows.map((r) => [
      r.number,
      {
        id: r.id,
        number: r.number,
        version: r.version,
        status: r.status,
        platformState: r.platformState,
        severity: r.severity,
        type: r.type,
        assignee: r.assignee,
        duplicateOf: r.duplicateOf,
        jiraKey: r.jiraKey,
        screenId: r.screenId,
        featureId: r.featureId,
        deleted: r.deletedAt !== null || r.screenDeleted !== null,
        hasDuplicates: dupes.has(r.number),
      },
    ]),
  );
}

interface ChangePlan extends ChangesPreview {
  planned: PlannedChange[];
  facts: Map<number, IssueFacts>;
  suggestions: SuggestionPlan | null;
  /** Row id → position in `suggestions.planned`. */
  newPlanned: Map<string, number>;
}

/** Versions of the pasted issues as previewed; Apply sends them back so a later edit is caught (409). */
export function planVersions(plan: Pick<ChangePlan, "facts">): Record<string, number> {
  return Object.fromEntries([...plan.facts.values()].map((f) => [String(f.number), f.version]));
}

/** Checks a paste against the project without writing anything. */
export async function planChanges(project: Project, input: unknown): Promise<ChangePlan> {
  const parsed = parseChanges(input);
  if (!parsed.ok) throw new ApiError("bad_request", parsed.error);
  if (parsed.project !== project.slug) {
    throw new ApiError("unprocessable", `These changes are for project "${parsed.project}", not this one ("${project.slug}").`);
  }
  const numbers = [...new Set(parsed.rows.flatMap((r) => (r.kind === "set" ? [r.issue] : [])))];
  const targets = [...new Set(parsed.rows.flatMap((r) => (r.kind === "set" && typeof r.set.duplicateOf === "number" ? [r.set.duplicateOf] : [])))];
  const news = parsed.rows.flatMap((r) => (r.kind === "new" ? [r] : []));
  const [facts, dup, suggestions] = await Promise.all([
    loadFacts(project, numbers),
    duplicateFacts(project.id, [], targets),
    news.length > 0 ? planSuggestions(project, { format: SUGGESTIONS_FORMAT, project: project.slug, suggestions: news.map((r) => r.suggestion) }) : Promise.resolve(null),
  ]);

  const newRows = new Map<number, NewRowPreview>();
  const newPlanned = new Map<string, number>();
  let k = 0;
  news.forEach((r, pos) => {
    const p = suggestions?.rows[pos];
    newRows.set(r.index, {
      index: r.index,
      where: p?.screenName ? `${p.screenName} (${r.suggestion.screenKey})` : r.suggestion.screenKey,
      label: `New suggestion: ${r.suggestion.elementName}`,
      severity: r.suggestion.severity,
      error: p ? p.error : "Couldn't check this suggestion.",
    });
    if (p?.ok) newPlanned.set(`${r.index}:new`, k++);
  });

  const { rows, planned } = planChangeRows({ rows: parsed.rows, issues: facts, targets: dup.targets, newRows });
  return { note: parsed.note, rows, planned, facts, suggestions, newPlanned };
}

// ---------- writing ----------

interface IssueWrite {
  facts: IssueFacts;
  set: Partial<Record<Exclude<ChangeField, "status">, string | number | null>>;
  state: PlatformState | null;
  changes: PlannedChange[];
}

/** Folds the field changes per issue; status changes go through SPEC §5 per platform. */
function buildWrites(planned: readonly PlannedChange[], facts: ReadonlyMap<number, IssueFacts>, by: string, round: number): IssueWrite[] {
  const byIssue = new Map<number, IssueWrite>();
  const now = new Date().toISOString();
  for (const c of planned) {
    const f = facts.get(c.number);
    if (!f) continue;
    const w = byIssue.get(c.number) ?? { facts: f, set: {}, state: null, changes: [] };
    if (c.field === "status") {
      const result = setPlatformStatus(w.state ?? f.platformState, c.platform, c.to as IssueStatus, by, now, round);
      if (!result.ok) throw new ApiError("conflict", `${snagId(c.number)}: ${result.message} Check again.`);
      w.state = result.state;
    } else {
      w.set[c.field] = c.to;
    }
    w.changes.push(c);
    byIssue.set(c.number, w);
  }
  return [...byIssue.values()];
}

const withoutRowId = (c: PlannedChange): Omit<PlannedChange, "rowId"> => ({ number: c.number, field: c.field, platform: c.platform, from: c.from, to: c.to });

const CONFLICT_MARK = "snag_changes_conflict";

/** One statement: every update guarded by the planned version; fewer rows than planned → the whole batch fails. */
function updateStatement(writes: readonly IssueWrite[]) {
  const payload = JSON.stringify(
    writes.map((w) => ({
      id: w.facts.id,
      version: w.facts.version,
      set_severity: "severity" in w.set,
      severity: w.set.severity ?? null,
      set_type: "type" in w.set,
      type: w.set.type ?? null,
      set_assignee: "assignee" in w.set,
      assignee: w.set.assignee ?? null,
      set_dup: "duplicateOf" in w.set,
      duplicate_of: w.set.duplicateOf ?? null,
      set_jira: "jiraKey" in w.set,
      jira_key: w.set.jiraKey ?? null,
      platform_state: w.state,
      status: w.state ? deriveStateStatus(w.state) : null,
    })),
  );
  return getDb().execute(sql`
    with p as (
      select * from jsonb_to_recordset(${payload}::jsonb) as p(
        id text, version int, set_severity boolean, severity text, set_type boolean, type text, set_assignee boolean, assignee text,
        set_dup boolean, duplicate_of int, set_jira boolean, jira_key text, platform_state jsonb, status text)
    ), u as (
      update ${issues} set
        severity = case when p.set_severity then p.severity::severity else ${issues.severity} end,
        -- B13: a severity set by Claude waits for a person to confirm it (SPEC §4).
        severity_confirmed_at = case when p.set_severity then null else ${issues.severityConfirmedAt} end,
        severity_confirmed_by = case when p.set_severity then null else ${issues.severityConfirmedBy} end,
        type = case when p.set_type then p.type::issue_type else ${issues.type} end,
        assignee = case when p.set_assignee then p.assignee else ${issues.assignee} end,
        duplicate_of = case when p.set_dup then p.duplicate_of else ${issues.duplicateOf} end,
        jira_key = case when p.set_jira then p.jira_key else ${issues.jiraKey} end,
        platform_state = coalesce(p.platform_state, ${issues.platformState}),
        status = coalesce(p.status::issue_status, ${issues.status}),
        version = ${issues.version} + 1,
        updated_at = now()
      from p
      where ${issues.id} = p.id and ${issues.version} = p.version and ${issues.deletedAt} is null
      returning ${issues.id}
    )
    select case when (select count(*) from u) = ${writes.length}::int then 1
      else cast(${CONFLICT_MARK} || ':' || (select count(*) from u)::text as int) end as ok`);
}

function eventFor(c: PlannedChange): { type: EventType; data: Record<string, unknown> } {
  if (c.field === "status") return { type: "status_changed", data: { platform: c.platform, from: c.from, to: c.to } };
  if (c.field === "jiraKey") return { type: "jira_keys_set", data: { number: c.number, from: c.from, to: c.to } };
  return { type: "issue_edited", data: { from: { [c.field]: c.from }, to: { [c.field]: c.to } } };
}

/** Writes the field changes and their events in one transaction; a version mismatch → 409, nothing written. */
async function writeAll(project: Project, writes: readonly IssueWrite[], by: string | null, extra: Record<string, unknown>): Promise<void> {
  if (writes.length === 0) return;
  const db = getDb();
  const rows = writes.flatMap((w) =>
    w.changes.map((c) => {
      const e = eventFor(c);
      return { projectId: project.id, issueId: w.facts.id, screenId: w.facts.screenId, type: e.type, by, data: { ...e.data, ...extra } };
    }),
  );
  try {
    await db.batch([updateStatement(writes), db.insert(events).values(rows)]);
  } catch (err) {
    if (String(err instanceof Error ? `${err.message} ${String((err as { cause?: unknown }).cause ?? "")}` : err).includes(CONFLICT_MARK)) {
      throw new ApiError("conflict", "Some of these issues changed since the preview — check again. Nothing was applied.");
    }
    throw err;
  }
  // Reopened linked issues turn their feature's Not checked / Works into Has issues (SPEC §8.1).
  const reopened = writes.filter((w) => w.facts.featureId && w.changes.some((c) => c.field === "status" && c.to === "open")).map((w) => w.facts.featureId!);
  if (reopened.length > 0) await syncHasIssues(project.id, [...new Set(reopened)], by ?? "api");
}

/**
 * Applies the chosen rows (`selected`: preview row ids; null = every applicable row). Field changes need `team`;
 * new suggestions don't. All field changes land together or not at all.
 */
export async function applyChanges(
  project: Project,
  input: unknown,
  opts: { by: string | null; team: boolean; selected: ReadonlySet<string> | null; versions?: Readonly<Record<string, number>> | null },
): Promise<ChangesApplied> {
  const plan = await planChanges(project, input);
  const pick = (id: string) => !opts.selected || opts.selected.has(id);
  const planned = plan.planned.filter((c) => pick(c.rowId));
  // The preview's versions: an issue edited since then (or a picked row that can no longer apply) → check again.
  if (opts.versions) {
    const stale = [...new Set(planned.map((c) => c.number))].some((n) => opts.versions![String(n)] !== undefined && opts.versions![String(n)] !== plan.facts.get(n)?.version);
    const lost = opts.selected ? [...opts.selected].some((id) => !id.endsWith(":new") && !plan.planned.some((c) => c.rowId === id)) : false;
    if (stale || lost) throw new ApiError("conflict", "Some of these issues changed since the preview — check again. Nothing was applied.");
  }
  if (planned.length > 0 && !opts.team) throw new ApiError("forbidden", "Changes to existing issues need the team passcode. Unlock, then apply again.");
  const newPositions = [...plan.newPlanned.entries()].filter(([id]) => pick(id)).map(([, pos]) => pos);
  if (planned.length === 0 && newPositions.length === 0) throw new ApiError("unprocessable", "Nothing to apply — every row was skipped.");

  const batch = randomUUID();
  const extra = { source: "claude", batch, ...(plan.note ? { note: plan.note } : {}) };
  await writeAll(project, buildWrites(planned, plan.facts, opts.by ?? "api", project.currentRound), opts.by, extra);

  let created: number[] = [];
  if (plan.suggestions && newPositions.length > 0) {
    const sub: SuggestionPlan = { rows: plan.suggestions.rows, planned: newPositions.map((p) => plan.suggestions!.planned[p]!) };
    created = (await addSuggestions(project, sub, opts.by, extra)).map((i) => i.number).sort((a, b) => a - b);
  }
  await getDb()
    .insert(events)
    .values({
      projectId: project.id,
      type: "changes_applied",
      by: opts.by,
      data: { ...extra, format: "snag-changes@1", changes: planned.map(withoutRowId), created },
    });
  return { batch, applied: planned.length, issues: [...new Set(planned.map((c) => c.number))].sort((a, b) => a - b), created, note: plan.note };
}

interface BatchSummary {
  batch: string;
  changes: Omit<PlannedChange, "rowId">[];
  created: number[];
}

async function findBatch(project: Project, batch: string): Promise<BatchSummary | null> {
  const rows = await getDb()
    .select({ data: events.data })
    .from(events)
    .where(and(eq(events.projectId, project.id), eq(events.type, "changes_applied"), sql`${events.data}->>'batch' = ${batch}`))
    .orderBy(desc(events.createdAt))
    .limit(1);
  const d = rows[0]?.data;
  if (!d) return null;
  return {
    batch,
    changes: Array.isArray(d.changes) ? (d.changes as Omit<PlannedChange, "rowId">[]) : [],
    created: Array.isArray(d.created) ? (d.created as number[]) : [],
  };
}

/**
 * Undo of one batch: each field still holding the value the batch set goes back (as one all-or-nothing write);
 * the batch's new suggestions that are still suggested are rejected. Fields changed since are left and listed.
 */
export async function undoChanges(project: Project, batch: string, opts: { by: string | null; team: boolean }): Promise<ChangesUndone> {
  const b = await findBatch(project, batch);
  if (!b) throw new ApiError("not_found", "That batch of changes doesn't exist.");
  const [done] = await getDb()
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.projectId, project.id), eq(events.type, "changes_applied"), sql`${events.data}->>'undoOf' = ${batch}`))
    .limit(1);
  if (done) throw new ApiError("conflict", "These changes were already undone.");
  if (b.changes.length > 0 && !opts.team) throw new ApiError("forbidden", "Undoing changes to existing issues needs the team passcode.");

  const facts = await loadFacts(project, [...new Set(b.changes.map((c) => c.number))]);
  const skipped: string[] = [];
  const reverts: PlannedChange[] = [];
  for (const [n, c] of [...b.changes].reverse().entries()) {
    const f = facts.get(c.number);
    const what = `${snagId(c.number)} ${c.field === "status" && c.platform ? `status on ${c.platform}` : FIELD_LABEL[c.field].toLowerCase()}`;
    if (!f || f.deleted) {
      skipped.push(`${what}: the issue is gone.`);
      continue;
    }
    const now = c.field === "status" ? (c.platform ? (f.platformState[c.platform as Platform]?.status ?? null) : null) : (f[c.field] as string | number | null);
    if (now !== c.to) {
      skipped.push(`${what}: changed since (now ${valueText(c.field, now)}).`);
      continue;
    }
    if (c.field === "status" && (c.from === null || !canTransition(c.to as IssueStatus, c.from as IssueStatus))) {
      skipped.push(`${what}: can't go back to ${valueText(c.field, c.from)}.`);
      continue;
    }
    reverts.push({ rowId: `undo:${n}`, number: c.number, field: c.field, platform: c.platform, from: c.to, to: c.from });
  }
  const extra = { undoOf: batch };
  await writeAll(project, buildWrites(reverts, facts, opts.by ?? "api", project.currentRound), opts.by, extra);

  let rejected: number[] = [];
  if (b.created.length > 0) {
    const rows = await getDb()
      .update(issues)
      .set({ deletedAt: new Date(), version: sql`${issues.version} + 1` })
      .where(and(eq(issues.projectId, project.id), inArray(issues.number, b.created), eq(issues.status, "suggested"), isNull(issues.deletedAt)))
      .returning({ id: issues.id, number: issues.number, screenId: issues.screenId });
    rejected = rows.map((r) => r.number).sort((a, x) => a - x);
    for (const n of b.created) if (!rejected.includes(n)) skipped.push(`${snagId(n)}: already accepted or rejected, so it stays.`);
    if (rows.length > 0) {
      await getDb()
        .insert(events)
        .values(rows.map((r) => ({ projectId: project.id, issueId: r.id, screenId: r.screenId, type: "issue_deleted" as const, by: opts.by, data: { rejected: true, ...extra } })));
    }
  }
  await getDb()
    .insert(events)
    .values({ projectId: project.id, type: "changes_applied", by: opts.by, data: { ...extra, changes: reverts.map(withoutRowId), rejected, skipped } });
  return { batch, reverted: reverts.length, rejected, skipped };
}
