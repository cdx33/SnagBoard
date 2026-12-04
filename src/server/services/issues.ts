import "server-only";
import { and, asc, eq, getTableColumns, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { EventType } from "@shared/constants";
import { STATUS_LABEL, statusChange } from "@/lib/issues/rules";
import { geometryProblem, type CreateIssueBody, type ListIssuesQuery, type PatchIssueBody } from "@/lib/issues/schemas";
import type { IssueDto, IssueGeometry, IssueWithReplies, ReplyDto } from "@/lib/issues/types";
import { getDb } from "../db";
import { buildShots, categories, events, issues, projects, replies, screens, type Issue, type Project, type Reply } from "../db/schema";
import { ApiError } from "../http";
import { requireScreen } from "./steps";

/** Issues, replies and their events (SPEC §4, §5, §6.2 — B05). */

const iso = (d: Date | null) => (d ? d.toISOString() : null);

type IssueRow = Issue & { screenKey: string; replyCount: number };

const issueSelection = {
  ...getTableColumns(issues),
  screenKey: screens.key,
  replyCount: sql<number>`(select count(*)::int from ${replies} where ${replies.issueId} = ${issues.id} and ${replies.deletedAt} is null)`.mapWith(
    Number,
  ),
};

export function toIssueDto(r: IssueRow): IssueDto {
  return {
    id: r.id,
    number: r.number,
    screenKey: r.screenKey,
    target: r.target,
    buildShotId: r.buildShotId,
    shape: r.shape,
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    elementName: r.elementName,
    body: r.body,
    severity: r.severity,
    status: r.status,
    source: r.source,
    roundCreated: r.roundCreated,
    lastConfirmedRound: r.lastConfirmedRound,
    jiraKey: r.jiraKey,
    authorName: r.authorName,
    resolvedAt: iso(r.resolvedAt),
    resolvedBy: r.resolvedBy,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    version: r.version,
    replyCount: r.replyCount,
  };
}

function toReplyDto(r: Reply): ReplyDto {
  return { id: r.id, authorName: r.authorName, body: r.body, createdAt: r.createdAt.toISOString() };
}

function selectIssues(where: SQL | undefined) {
  return getDb().select(issueSelection).from(issues).innerJoin(screens, eq(screens.id, issues.screenId)).where(where);
}

/** The issue row by number, including soft-deleted ones (null if it never existed). */
async function findIssue(projectId: string, number: number): Promise<IssueRow | null> {
  const [row] = await selectIssues(and(eq(issues.projectId, projectId), eq(issues.number, number), isNull(screens.deletedAt))).limit(1);
  return row ?? null;
}

async function requireLiveIssue(projectId: string, number: number): Promise<IssueRow> {
  const row = await findIssue(projectId, number);
  if (!row) throw new ApiError("not_found", `Issue #${number} not found.`);
  if (row.deletedAt) throw new ApiError("not_found", `Issue #${number} was deleted.`, { deleted: true });
  return row;
}

function conflict(latest: IssueRow | null, message = "Someone else changed this — updated to the latest."): ApiError {
  return new ApiError("conflict", message, { latest: latest && !latest.deletedAt ? toIssueDto(latest) : null });
}

function requireName(by: string | null): string {
  if (!by) throw new ApiError("unprocessable", "Set your name first.");
  return by;
}

async function logEvents(
  project: Project,
  row: Pick<Issue, "id" | "screenId">,
  list: { type: EventType; data?: Record<string, unknown> }[],
  by: string | null,
) {
  if (list.length === 0) return;
  await getDb()
    .insert(events)
    .values(list.map((e) => ({ projectId: project.id, issueId: row.id, screenId: row.screenId, type: e.type, by, data: e.data ?? null })));
}

// ---------- read ----------

export async function listIssues(project: Project, q: ListIssuesQuery): Promise<IssueDto[]> {
  const where: (SQL | undefined)[] = [eq(issues.projectId, project.id), isNull(issues.deletedAt), isNull(screens.deletedAt)];
  if (q.screen) where.push(eq(screens.key, q.screen));
  if (q.status && q.status !== "all") where.push(inArray(issues.status, q.status));
  if (q.severity) where.push(inArray(issues.severity, q.severity));
  if (q.round) where.push(eq(issues.roundCreated, q.round));
  if (q.source) where.push(eq(issues.source, q.source));
  if (q.hasJira !== undefined) where.push(q.hasJira ? isNotNull(issues.jiraKey) : isNull(issues.jiraKey));
  if (q.category) {
    where.push(
      inArray(
        screens.categoryId,
        getDb()
          .select({ id: categories.id })
          .from(categories)
          .where(and(eq(categories.projectId, project.id), eq(categories.key, q.category))),
      ),
    );
  }
  const rows = await selectIssues(and(...where)).orderBy(asc(issues.number));
  return rows.map(toIssueDto);
}

/** Issues by id (live ones only), in number order. */
export async function listIssuesByIds(ids: string[]): Promise<IssueDto[]> {
  if (ids.length === 0) return [];
  const rows = await selectIssues(and(inArray(issues.id, ids), isNull(issues.deletedAt))).orderBy(asc(issues.number));
  return rows.map(toIssueDto);
}

export async function getIssueWithReplies(project: Project, number: number): Promise<IssueWithReplies> {
  const row = await requireLiveIssue(project.id, number);
  const list = await getDb()
    .select()
    .from(replies)
    .where(and(eq(replies.issueId, row.id), isNull(replies.deletedAt)))
    .orderBy(asc(replies.createdAt));
  return { issue: toIssueDto(row), replies: list.map(toReplyDto) };
}

// ---------- create ----------

/**
 * Creates an `open` human issue. The number comes from `projects.last_issue_number`, bumped in the
 * same statement as the insert: the project row lock serialises concurrent creates, and numbers are
 * never reused (SPEC §4). Neon's HTTP driver has no interactive transactions, so this is one statement.
 */
export async function createIssue(project: Project, input: CreateIssueBody, by: string | null): Promise<IssueDto> {
  const author = requireName(by);
  const screen = await requireScreen(project.id, input.screenKey);
  let buildShotId: string | null = null;
  if (input.target === "build") {
    const [shot] = await getDb()
      .select({ id: buildShots.id })
      .from(buildShots)
      .where(and(eq(buildShots.id, input.buildShotId ?? ""), eq(buildShots.screenId, screen.id), isNull(buildShots.deletedAt)))
      .limit(1);
    if (!shot) throw new ApiError("unprocessable", "That build shot isn't on this screen any more. Reload and try again.");
    buildShotId = shot.id;
  }
  const w = input.shape === "box" ? (input.w ?? null) : null;
  const h = input.shape === "box" ? (input.h ?? null) : null;

  const result = await getDb().execute<{ id: string }>(sql`
    with n as (
      update ${projects} set last_issue_number = last_issue_number + 1
      where id = ${project.id}
      returning last_issue_number
    )
    insert into ${issues}
      (project_id, screen_id, number, target, build_shot_id, shape, x, y, w, h,
       element_name, body, severity, status, source, round_created, author_name)
    values
      (${project.id}, ${screen.id}, (select last_issue_number from n), ${input.target}, ${buildShotId}, ${input.shape},
       ${input.x}, ${input.y}, ${w}, ${h},
       ${input.elementName}, ${input.body}, ${input.severity}, 'open', 'human', ${project.currentRound}, ${author})
    returning id`);
  const id = result.rows[0]?.id;
  if (!id) throw new ApiError("internal", "Couldn't save the issue. Try again.");

  const [row] = await selectIssues(eq(issues.id, id)).limit(1);
  if (!row) throw new ApiError("internal", "Couldn't save the issue. Try again.");
  await logEvents(project, row, [{ type: "issue_created", data: { number: row.number, target: row.target, shape: row.shape } }], author);
  return toIssueDto(row);
}

// ---------- update ----------

const geometryOf = (r: Pick<Issue, "x" | "y" | "w" | "h">): IssueGeometry => ({ x: r.x, y: r.y, w: r.w, h: r.h });
const sameNum = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-9);

/**
 * Edit / move / status change / restore with optimistic concurrency (SPEC §6.2): `version` must match,
 * status changes must be allowed (SPEC §5), else 409 with the latest row.
 */
export async function updateIssue(project: Project, number: number, change: PatchIssueBody, by: string | null): Promise<IssueDto> {
  const current = await findIssue(project.id, number);
  if (!current) throw new ApiError("not_found", `Issue #${number} not found.`);
  if (current.deletedAt && !change.restore) throw new ApiError("not_found", `Issue #${number} was deleted.`, { deleted: true });
  if (change.version !== undefined && current.version !== change.version) throw conflict(current);

  const set: Partial<typeof issues.$inferInsert> = {};
  const log: { type: EventType; data?: Record<string, unknown> }[] = [];

  const from: Record<string, unknown> = {};
  const to: Record<string, unknown> = {};
  for (const field of ["elementName", "body", "severity"] as const) {
    const value = change[field];
    if (value !== undefined && value !== current[field]) {
      from[field] = current[field];
      to[field] = value;
    }
  }
  if (Object.keys(to).length > 0) {
    Object.assign(set, to);
    log.push({ type: "issue_edited", data: { from, to } });
  }

  if (change.geometry) {
    const g = change.geometry;
    const problem = geometryProblem(current.shape, g);
    if (problem) throw new ApiError("bad_request", problem);
    const old = geometryOf(current);
    if (!sameNum(g.x, old.x) || !sameNum(g.y, old.y) || !sameNum(g.w, old.w) || !sameNum(g.h, old.h)) {
      Object.assign(set, g);
      log.push({ type: "issue_moved", data: { from: old, to: g } });
    }
  }

  if (change.status && change.status !== current.status) {
    const patch = statusChange(current.status, change.status);
    if (!patch) {
      throw conflict(current, `This issue can't go from ${STATUS_LABEL[current.status]} to ${STATUS_LABEL[change.status]}.`);
    }
    set.status = patch.status;
    set.resolvedAt = patch.resolved ? new Date() : null;
    set.resolvedBy = patch.resolved ? by : null;
    log.push({ type: "status_changed", data: { from: current.status, to: patch.status } });
  }

  if (change.restore && current.deletedAt) {
    set.deletedAt = null;
    log.push({ type: "issue_restored" });
  }

  // Team only (the route checks). `null` clears the key.
  if (change.jiraKey !== undefined && change.jiraKey !== current.jiraKey) {
    set.jiraKey = change.jiraKey;
    log.push({ type: "jira_keys_set", data: { number: current.number, from: current.jiraKey, to: change.jiraKey } });
  }

  if (log.length === 0) return toIssueDto(current);

  // Without a `version` (a request that only sets `jiraKey`) the write is not conditional.
  const [row] = await getDb()
    .update(issues)
    .set({ ...set, version: sql`${issues.version} + 1` })
    .where(and(eq(issues.id, current.id), change.version === undefined ? undefined : eq(issues.version, change.version)))
    .returning();
  if (!row) throw conflict(await findIssue(project.id, number));
  await logEvents(project, row, log, by);
  return toIssueDto({ ...row, screenKey: current.screenKey, replyCount: current.replyCount });
}

/**
 * Sets (or clears, with `null`) Jira keys for many issues at once — the "Paste Jira keys" dialog
 * (team). Unknown or deleted issue numbers are returned in `missing` and skipped.
 */
export async function setJiraKeys(
  project: Project,
  keys: Record<string, string | null>,
  by: string | null,
): Promise<{ updated: { number: number; jiraKey: string | null }[]; missing: number[] }> {
  const wanted = Object.entries(keys).map(([n, key]) => ({ number: Number(n), key }));
  const payload = JSON.stringify(Object.fromEntries(wanted.map((w) => [String(w.number), w.key])));
  const result = await getDb().execute<{ number: number; jira_key: string | null }>(sql`
    update ${issues} set jira_key = v.value, version = ${issues.version} + 1, updated_at = now()
    from jsonb_each_text(${payload}::jsonb) as v(key, value)
    where ${issues.projectId} = ${project.id} and ${issues.deletedAt} is null and ${issues.number} = v.key::int
      and exists (select 1 from ${screens} where ${screens.id} = ${issues.screenId} and ${screens.deletedAt} is null)
    returning ${issues.number} as number, ${issues.jiraKey} as jira_key`);
  const updated = result.rows.map((r) => ({ number: Number(r.number), jiraKey: r.jira_key })).sort((a, b) => a.number - b.number);
  const done = new Set(updated.map((u) => u.number));
  const missing = wanted.map((w) => w.number).filter((n) => !done.has(n));
  if (updated.length > 0) {
    await getDb().insert(events).values({
      projectId: project.id,
      type: "jira_keys_set",
      by,
      data: { count: updated.length, keys: Object.fromEntries(updated.map((u) => [String(u.number), u.jiraKey])) },
    });
  }
  return { updated, missing };
}

/** Soft delete (SPEC §2): undo = PATCH `{ restore: true }` with the returned version. */
export async function deleteIssue(
  project: Project,
  number: number,
  version: number,
  by: string | null,
  data?: Record<string, unknown>,
): Promise<IssueDto> {
  const current = await requireLiveIssue(project.id, number);
  if (current.version !== version) throw conflict(current);
  const [row] = await getDb()
    .update(issues)
    .set({ deletedAt: new Date(), version: sql`${issues.version} + 1` })
    .where(and(eq(issues.id, current.id), eq(issues.version, version), isNull(issues.deletedAt)))
    .returning();
  if (!row) throw conflict(await findIssue(project.id, number));
  await logEvents(project, row, [{ type: "issue_deleted", data }], by);
  return toIssueDto({ ...row, screenKey: current.screenKey, replyCount: current.replyCount });
}

async function requireSuggested(project: Project, number: number, version: number): Promise<IssueRow> {
  const current = await requireLiveIssue(project.id, number);
  if (current.version !== version) throw conflict(current);
  if (current.status !== "suggested") throw conflict(current, "This suggestion was already decided — updated to the latest.");
  return current;
}

/** Suggested → open (any link holder, SPEC §5). */
export async function acceptIssue(project: Project, number: number, version: number, by: string | null): Promise<IssueDto> {
  await requireSuggested(project, number, version);
  return updateIssue(project, number, { version, status: "open" }, by);
}

/** Rejecting a suggestion soft-deletes it (SPEC §5). */
export async function rejectIssue(project: Project, number: number, version: number, by: string | null): Promise<IssueDto> {
  await requireSuggested(project, number, version);
  return deleteIssue(project, number, version, by, { rejected: true });
}

// ---------- re-check (SPEC §5) ----------

/**
 * Re-check "Still there": sets `lastConfirmedRound = currentRound` on an open issue from an earlier
 * round. ("Fixed" is the normal open → resolved change.) Logged as `issue_edited` with a `recheck`
 * marker, since SPEC §4 has no event type of its own for it.
 */
export async function confirmStillThere(project: Project, number: number, version: number, by: string | null): Promise<IssueDto> {
  const current = await requireLiveIssue(project.id, number);
  if (current.version !== version) throw conflict(current);
  if (current.status !== "open" || current.roundCreated >= project.currentRound) {
    throw conflict(current, "This issue isn't waiting for a re-check — updated to the latest.");
  }
  if (current.lastConfirmedRound === project.currentRound) return toIssueDto(current);
  const [row] = await getDb()
    .update(issues)
    .set({ lastConfirmedRound: project.currentRound, version: sql`${issues.version} + 1` })
    .where(and(eq(issues.id, current.id), eq(issues.version, version), eq(issues.status, "open"), isNull(issues.deletedAt)))
    .returning();
  if (!row) throw conflict(await findIssue(project.id, number));
  await logEvents(
    project,
    row,
    [{ type: "issue_edited", data: { recheck: "still_there", round: project.currentRound, from: { lastConfirmedRound: current.lastConfirmedRound }, to: { lastConfirmedRound: project.currentRound } } }],
    by,
  );
  return toIssueDto({ ...row, screenKey: current.screenKey, replyCount: current.replyCount });
}

// ---------- replies ----------

export async function addReply(project: Project, number: number, body: string, by: string | null): Promise<ReplyDto> {
  const author = requireName(by);
  const issue = await requireLiveIssue(project.id, number);
  const [row] = await getDb().insert(replies).values({ issueId: issue.id, authorName: author, body }).returning();
  await logEvents(project, issue, [{ type: "reply_added", data: { replyId: row!.id } }], author);
  return toReplyDto(row!);
}

/** Soft delete / restore a reply (no event type exists for these; SPEC §4). */
export async function setReplyDeleted(project: Project, number: number, replyId: string, deleted: boolean): Promise<ReplyDto> {
  const issue = await requireLiveIssue(project.id, number);
  const [row] = await getDb()
    .update(replies)
    .set({ deletedAt: deleted ? new Date() : null })
    .where(and(eq(replies.id, replyId), eq(replies.issueId, issue.id)))
    .returning();
  if (!row) throw new ApiError("not_found", "Reply not found.");
  return toReplyDto(row);
}

/** Issues of one screen for the step's first server render (same shape as the API). */
export async function listScreenIssues(project: Project, screenKey: string): Promise<IssueDto[]> {
  return listIssues(project, { screen: screenKey });
}
