import "server-only";
import { and, asc, eq, getTableColumns, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { PLATFORM_LABEL, type AutoData, type AutoDataField, type EventType, type Platform } from "@shared/constants";
import {
  addPlatform,
  deriveStateStatus,
  issueProgress,
  platformKeys,
  removePlatform,
  setPlatformStatus,
  stateFor,
  toPlatformDtos,
  type PlatformState,
} from "@/lib/issues/platforms";
import { duplicateProblem, type DuplicateTarget } from "@/lib/issues/duplicates";
import { STATUS_LABEL } from "@/lib/issues/rules";
import { geometryProblem, type CreateIssueBody, type ListIssuesQuery, type PatchIssueBody } from "@/lib/issues/schemas";
import type { IssueDto, IssueGeometry, IssueWithReplies, ReplyDto } from "@/lib/issues/types";
import { getDb } from "../db";
import {
  buildShots,
  categories,
  events,
  featureCatalogue,
  issues,
  projects,
  replies,
  screens,
  type Issue,
  type Project,
  type Reply,
} from "../db/schema";
import { ApiError } from "../http";
import { prepareIssueFeature, syncHasIssues } from "./features";
import { requirePlatform } from "./platforms";
import { requireScreen } from "./steps";
import { remeasureLater } from "../visual-facts";
import { elementLabel, expectedSuggestion, type IssueElement } from "@shared/element";
import { specLine, type ExpectedSpecs } from "@shared/expected-specs";
import { nameFromDescription } from "@/lib/issues/element-name";
import { visibleScreen } from "./visible-screen";

/** Issues, replies and their events (SPEC §4, §5, §6.2 — B05). */

const iso = (d: Date | null) => (d ? d.toISOString() : null);

type IssueRow = Issue & { screenKey: string; replyCount: number; buildPlatform: Platform | null; duplicates: number[] };

const issueSelection = {
  ...getTableColumns(issues),
  screenKey: screens.key,
  buildPlatform: sql<Platform | null>`(select ${buildShots.platform} from ${buildShots} where ${buildShots.id} = ${issues.buildShotId})`,
  replyCount: sql<number>`(select count(*)::int from ${replies} where ${replies.issueId} = ${issues.id} and ${replies.deletedAt} is null)`.mapWith(
    Number,
  ),
  /** Live duplicates pointing at this issue (SPEC §5), ascending; text so every driver returns the same thing. */
  duplicates: sql<number[]>`(select coalesce(string_agg(d.number::text, ',' order by d.number), '') from issues d join screens ds on ds.id = d.screen_id
    where d.project_id = ${issues.projectId} and d.duplicate_of = ${issues.number} and d.deleted_at is null and ds.deleted_at is null)`.mapWith((v: string | null) =>
    v ? v.split(",").map(Number) : [],
  ),
};

export function toIssueDto(r: IssueRow): IssueDto {
  return {
    id: r.id,
    number: r.number,
    screenKey: r.screenKey,
    target: r.target,
    buildShotId: r.buildShotId,
    buildPlatform: r.buildPlatform,
    shape: r.shape,
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    elementName: r.elementName,
    body: r.body,
    severity: r.severity,
    status: r.status,
    platforms: toPlatformDtos(r.platformState),
    source: r.source,
    roundCreated: r.roundCreated,
    jiraKey: r.jiraKey,
    proposalUrl: r.proposalUrl ?? null,
    assignee: r.assignee,
    type: r.type,
    expectedSpecs: r.expectedSpecs,
    element: r.element ?? null,
    visualFacts: r.visualFacts ?? null,
    featureId: r.featureId,
    autoData: r.autoData ?? null,
    duplicateOf: r.duplicateOf,
    duplicates: r.duplicates,
    lastSentAt: iso(r.lastSentAt),
    lastSentTo: r.lastSentTo,
    severityConfirmed: r.severityConfirmedAt !== null,
    progress: issueProgress(r.platformState, r.roundCreated),
    authorName: r.authorName,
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

/** `feature` filter (SPEC §9): comma list of catalogue keys; `none` = issues without a feature. */
export function featureFilter(keys: readonly string[]): SQL | undefined {
  const named = keys.filter((k) => k !== "none");
  const parts: SQL[] = [];
  if (named.length > 0) {
    parts.push(inArray(issues.featureId, getDb().select({ id: featureCatalogue.id }).from(featureCatalogue).where(inArray(featureCatalogue.key, named))));
  }
  if (keys.includes("none")) parts.push(isNull(issues.featureId));
  return or(...parts);
}

/** B17: the issue still has auto data nobody confirmed or removed. */
const HAS_AUTO_DATA = sql`(${issues.autoData} ->> 'expected' = 'true' or ${issues.autoData} ->> 'feature' = 'true')`;

/** B17 (SPEC §8 item 10): issues (any status, not suggested) on visible screens with unconfirmed auto data. */
export async function countAutoDataIssues(project: Project): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(issues)
    .innerJoin(screens, eq(screens.id, issues.screenId))
    .where(and(eq(issues.projectId, project.id), isNull(issues.deletedAt), visibleScreen(), sql`${issues.status} <> 'suggested'`, HAS_AUTO_DATA));
  return row?.n ?? 0;
}

export async function listIssues(project: Project, q: ListIssuesQuery): Promise<IssueDto[]> {
  // A screen's own list (`screen=`) reaches a hidden duplicate's issues too (its banner page); every other list skips them.
  const where: (SQL | undefined)[] = [eq(issues.projectId, project.id), isNull(issues.deletedAt), q.screen ? isNull(screens.deletedAt) : visibleScreen()];
  if (q.screen) where.push(eq(screens.key, q.screen));
  if (q.platform) where.push(sql`(${issues.platformState} -> ${q.platform}) is not null`);
  if (q.status && q.status !== "all") {
    where.push(
      q.platform
        ? sql`(${issues.platformState} -> ${q.platform} ->> 'status') in (${sql.join(q.status.map((s) => sql`${s}`), sql`, `)})`
        : inArray(issues.status, q.status),
    );
  }
  if (q.assignee) where.push(sql`lower(${issues.assignee}) = lower(${q.assignee})`);
  if (q.numbers) where.push(inArray(issues.number, q.numbers));
  if (q.severity) where.push(inArray(issues.severity, q.severity));
  if (q.type) {
    const types = q.type.filter((t) => t !== "none");
    const parts: SQL[] = [];
    if (types.length > 0) parts.push(inArray(issues.type, types));
    if (q.type.includes("none")) parts.push(isNull(issues.type));
    where.push(or(...parts));
  }
  if (q.feature) where.push(featureFilter(q.feature));
  if (q.round) where.push(eq(issues.roundCreated, q.round));
  if (q.source) where.push(eq(issues.source, q.source));
  if (q.hasJira !== undefined) where.push(q.hasJira ? isNotNull(issues.jiraKey) : isNull(issues.jiraKey));
  if (q.confirmed !== undefined) where.push(q.confirmed ? isNotNull(issues.severityConfirmedAt) : isNull(issues.severityConfirmedAt));
  if (q.autoData !== undefined) where.push(q.autoData ? HAS_AUTO_DATA : sql`not coalesce(${HAS_AUTO_DATA}, false)`);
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

/** Assignee names used on the project's live issues (suggestions for the Assignee fields), A–Z. */
export async function listAssignees(projectId: string): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ name: issues.assignee })
    .from(issues)
    .where(and(eq(issues.projectId, projectId), isNull(issues.deletedAt), isNotNull(issues.assignee)));
  return rows
    .map((r) => r.name)
    .filter((n): n is string => n !== null)
    .sort((a, b) => a.localeCompare(b));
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
  let platform: Platform;
  if (input.target === "build") {
    const [shot] = await getDb()
      .select({ id: buildShots.id, platform: buildShots.platform })
      .from(buildShots)
      .where(and(eq(buildShots.id, input.buildShotId ?? ""), eq(buildShots.screenId, screen.id), isNull(buildShots.deletedAt)))
      .limit(1);
    if (!shot) throw new ApiError("unprocessable", "That build shot isn't on this screen any more. Reload and try again.");
    buildShotId = shot.id;
    if (input.platform && input.platform !== shot.platform) {
      throw new ApiError("unprocessable", `That build shot is ${PLATFORM_LABEL[shot.platform]}, not ${PLATFORM_LABEL[input.platform]}.`);
    }
    platform = requirePlatform(project, shot.platform);
  } else {
    platform = requirePlatform(project, input.platform);
  }
  const state = JSON.stringify(stateFor([platform], "open"));
  const w = input.shape === "box" ? (input.w ?? null) : null;
  const h = input.shape === "box" ? (input.h ?? null) : null;
  // B17: Expected only when a person attached it; with a node element the server builds it for the element's kind.
  const element = input.element ?? null;
  const expectedSpecs = input.expectedSpecs ? attachedExpected(element, input.expectedSpecs) : null;
  const elementName = input.elementName ?? (element ? element.name.trim().slice(0, 60) : "") ;
  const name = elementName.length >= 2 ? elementName : nameFromDescription(input.body);
  const expected = expectedSpecs ? JSON.stringify(expectedSpecs) : null;
  const elementJson = element ? JSON.stringify(element) : null;
  const featureId = await prepareIssueFeature(project.id, input.featureId);

  const result = await getDb().execute<{ id: string }>(sql`
    with n as (
      update ${projects} set last_issue_number = last_issue_number + 1
      where id = ${project.id}
      returning last_issue_number
    )
    insert into ${issues}
      (project_id, screen_id, number, target, build_shot_id, shape, x, y, w, h,
       element_name, body, severity, status, platform_state, source, round_created, author_name, type, expected_specs, element, feature_id,
       severity_confirmed_at, severity_confirmed_by)
    values
      (${project.id}, ${screen.id}, (select last_issue_number from n), ${input.target}, ${buildShotId}, ${input.shape},
       ${input.x}, ${input.y}, ${w}, ${h},
       ${name}, ${input.body}, ${input.severity}, 'open', ${state}::jsonb, 'human', ${project.currentRound}, ${author},
       ${input.type ?? null}, ${expected}::jsonb, ${elementJson}::jsonb, ${featureId}, now(), ${author})
    returning id`);
  const id = result.rows[0]?.id;
  if (!id) throw new ApiError("internal", "Couldn't save the issue. Try again.");

  const [row] = await selectIssues(eq(issues.id, id)).limit(1);
  if (!row) throw new ApiError("internal", "Couldn't save the issue. Try again.");
  await logEvents(project, row, [{ type: "issue_created", data: { number: row.number, target: row.target, shape: row.shape, platform } }], author);
  await syncHasIssues(project.id, [featureId], author);
  if (row.target === "build") remeasureLater([row.id]);
  return toIssueDto(row);
}

// ---------- update ----------

/** The duplicate facts for rule checks (SPEC §5): the target issues by number and which subjects have duplicates. */
export async function duplicateFacts(
  projectId: string,
  subjects: readonly number[],
  targets: readonly number[],
): Promise<{ targets: Map<number, DuplicateTarget>; withDuplicates: Set<number> }> {
  const db = getDb();
  const [targetRows, dupRows] = await Promise.all([
    targets.length === 0
      ? Promise.resolve([])
      : db
          .select({ number: issues.number, status: issues.status, duplicateOf: issues.duplicateOf, deletedAt: issues.deletedAt, screenDeleted: screens.deletedAt })
          .from(issues)
          .innerJoin(screens, eq(screens.id, issues.screenId))
          .where(and(eq(issues.projectId, projectId), inArray(issues.number, [...targets]))),
    subjects.length === 0
      ? Promise.resolve([])
      : db
          .selectDistinct({ number: issues.duplicateOf })
          .from(issues)
          .where(and(eq(issues.projectId, projectId), isNull(issues.deletedAt), inArray(issues.duplicateOf, [...subjects]))),
  ]);
  return {
    targets: new Map(
      targetRows.map((r) => [
        r.number,
        { number: r.number, status: r.status, duplicateOf: r.duplicateOf, deleted: r.deletedAt !== null || r.screenDeleted !== null },
      ]),
    ),
    withDuplicates: new Set(dupRows.map((r) => r.number).filter((n): n is number => n !== null)),
  };
}

const elementLabelOf = (e: IssueElement | null | undefined) => (e ? elementLabel(e) : null);
const expectedLabelOf = (s: ExpectedSpecs | null | undefined) => (s ? specLine(s) : null);

/** B17: the Expected to store when a person attaches it — built from a node element, else the client's value. */
function attachedExpected(element: IssueElement | null, sent: ExpectedSpecs): ExpectedSpecs | null {
  return element?.nodeId ? expectedSuggestion(element) : sent;
}

/** `autoData` without `field`; null when nothing is left. */
function withoutAuto(a: AutoData | null, field: AutoDataField): AutoData | null {
  if (!a?.[field]) return a;
  const next = { ...a };
  delete next[field];
  return Object.keys(next).length > 0 ? next : null;
}
const sameElement = (a: IssueElement | null, b: IssueElement | null) =>
  a === null || b === null ? a === b : a.nodeId === b.nodeId && a.name === b.name && a.source === b.source && a.path === b.path;

const geometryOf = (r: Pick<Issue, "x" | "y" | "w" | "h">): IssueGeometry => ({ x: r.x, y: r.y, w: r.w, h: r.h });
const sameNum = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-9);
const sameGeometry = (a: IssueGeometry, b: IssueGeometry) => sameNum(a.x, b.x) && sameNum(a.y, b.y) && sameNum(a.w, b.w) && sameNum(a.h, b.h);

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

  // B13 (SPEC §4): a person's severity change or "Confirm severity" confirms it; a change without the flag (Claude,
  // scripts) leaves it for a person to confirm.
  if (to.severity !== undefined || change.severityConfirmed) {
    const confirmed = change.severityConfirmed === true;
    if (confirmed) {
      set.severityConfirmedAt = new Date();
      set.severityConfirmedBy = by ?? "api";
      if (current.severityConfirmedAt === null && to.severity === undefined) {
        log.push({ type: "issue_edited", data: { from: { severityConfirmed: false }, to: { severityConfirmed: true } } });
      }
    } else {
      set.severityConfirmedAt = null;
      set.severityConfirmedBy = null;
    }
  }

  // B16 retarget (SPEC §6.2). B17: a retarget removes an attached Expected unless the request attaches it again.
  let autoData: AutoData | null = current.autoData;
  const retarget = change.element !== undefined && !sameElement(change.element, current.element);
  const element = retarget ? (change.element ?? null) : current.element;
  if (retarget) {
    set.element = change.element ?? null;
    log.push({ type: "issue_edited", data: { from: { element: elementLabelOf(current.element) }, to: { element: elementLabelOf(change.element) } } });
  }
  const expectedChange = change.expectedSpecs !== undefined ? change.expectedSpecs : retarget && current.expectedSpecs ? null : undefined;
  if (expectedChange !== undefined) {
    const next = expectedChange ? attachedExpected(element, expectedChange) : null;
    if (expectedLabelOf(next) !== expectedLabelOf(current.expectedSpecs) || (next === null) !== (current.expectedSpecs === null)) {
      set.expectedSpecs = next;
      log.push({ type: "issue_edited", data: { from: { expected: expectedLabelOf(current.expectedSpecs) }, to: { expected: expectedLabelOf(next) } } });
    }
    autoData = withoutAuto(autoData, "expected");
  }

  let state: PlatformState = current.platformState;

  if (change.assignee !== undefined && change.assignee !== current.assignee) {
    set.assignee = change.assignee;
    log.push({ type: "issue_edited", data: { from: { assignee: current.assignee }, to: { assignee: change.assignee } } });
  }

  if (change.type !== undefined && change.type !== current.type) {
    set.type = change.type;
    log.push({ type: "issue_edited", data: { from: { type: current.type }, to: { type: change.type } } });
  }

  if (change.featureId !== undefined && change.featureId !== current.featureId) {
    set.featureId = await prepareIssueFeature(project.id, change.featureId);
    log.push({ type: "issue_edited", data: { from: { featureId: current.featureId }, to: { featureId: set.featureId } } });
    autoData = withoutAuto(autoData, "feature");
  }

  // B17: a person keeps an auto-attached value.
  if (change.confirmAuto && current.autoData?.[change.confirmAuto]) {
    autoData = withoutAuto(autoData, change.confirmAuto);
    log.push({ type: "issue_edited", data: { confirmed: change.confirmAuto } });
  }
  if (autoData !== current.autoData) set.autoData = autoData;

  if (change.alsoOn && !state[change.alsoOn]) {
    requirePlatform(project, change.alsoOn);
    const from = platformKeys(state);
    state = addPlatform(state, change.alsoOn);
    log.push({ type: "issue_edited", data: { from: { platforms: from }, to: { platforms: platformKeys(state) } } });
  }
  if (change.removeFrom && state[change.removeFrom]) {
    const next = removePlatform(state, change.removeFrom);
    if (!next) throw new ApiError("unprocessable", "An issue stays on at least one platform.");
    const from = platformKeys(state);
    state = next;
    log.push({ type: "issue_edited", data: { from: { platforms: from }, to: { platforms: platformKeys(state) } } });
  }

  if (change.geometry) {
    const g = change.geometry;
    const problem = geometryProblem(current.shape, g);
    if (problem) throw new ApiError("bad_request", problem);
    const p = change.platform;
    // A build issue dragged on its other platform keeps its own place there (SPEC §6.2).
    if (p && current.target === "build" && current.buildPlatform !== null && p !== current.buildPlatform) {
      const entry = state[p];
      if (!entry) throw new ApiError("unprocessable", `This issue isn't on ${PLATFORM_LABEL[p]}.`);
      const shotId = change.buildShotId ?? entry.place?.buildShotId;
      if (!shotId) throw new ApiError("bad_request", "buildShotId: say which build shot the pin is on.");
      const [shot] = await getDb()
        .select({ id: buildShots.id })
        .from(buildShots)
        .where(and(eq(buildShots.id, shotId), eq(buildShots.screenId, current.screenId), eq(buildShots.platform, p), isNull(buildShots.deletedAt)))
        .limit(1);
      if (!shot) throw new ApiError("unprocessable", "That build shot isn't on this screen any more. Reload and try again.");
      const old = entry.place ? geometryOf(entry.place) : geometryOf(current);
      if (entry.place?.buildShotId !== shot.id || !sameGeometry(g, old)) {
        state = { ...state, [p]: { ...entry, place: { buildShotId: shot.id, ...g } } };
        log.push({ type: "issue_moved", data: { platform: p, from: old, to: g } });
      }
    } else {
      const old = geometryOf(current);
      if (!sameGeometry(g, old)) {
        Object.assign(set, g);
        log.push({ type: "issue_moved", data: { from: old, to: g } });
      }
    }
  }

  if (change.status) {
    if (change.platform && !state[change.platform]) {
      throw conflict(current, `This issue isn't on ${PLATFORM_LABEL[change.platform]} — updated to the latest.`);
    }
    const result = setPlatformStatus(state, change.platform ?? null, change.status, by ?? "api", new Date().toISOString(), project.currentRound);
    if (!result.ok) {
      const from = change.platform ? state[change.platform]!.status : deriveStateStatus(state);
      throw conflict(current, `This issue can't go from ${STATUS_LABEL[from]} to ${STATUS_LABEL[change.status]}.`);
    }
    state = result.state;
    for (const c of result.changed) log.push({ type: "status_changed", data: { platform: c.platform, from: c.from, to: c.to } });
  }

  if (state !== current.platformState) {
    set.platformState = state;
    set.status = deriveStateStatus(state);
  }

  if (change.restore && current.deletedAt) {
    set.deletedAt = null;
    log.push({ type: "issue_restored" });
  }

  if (change.duplicateOf !== undefined && change.duplicateOf !== current.duplicateOf) {
    if (change.duplicateOf !== null) {
      const facts = await duplicateFacts(project.id, [current.number], [change.duplicateOf]);
      const problem = duplicateProblem(
        { number: current.number, status: current.status, hasDuplicates: facts.withDuplicates.has(current.number) },
        change.duplicateOf,
        facts.targets.get(change.duplicateOf) ?? null,
      );
      if (problem) throw new ApiError("unprocessable", problem);
    }
    set.duplicateOf = change.duplicateOf;
    log.push({ type: "issue_edited", data: { from: { duplicateOf: current.duplicateOf }, to: { duplicateOf: change.duplicateOf } } });
  }

  // Team only (the route checks). `null` clears the key.
  if (change.jiraKey !== undefined && change.jiraKey !== current.jiraKey) {
    set.jiraKey = change.jiraKey;
    log.push({ type: "jira_keys_set", data: { number: current.number, from: current.jiraKey, to: change.jiraKey } });
  }

  // B19: anyone with the link sets it; removing (`null`) is team only (the route checks).
  if (change.proposalUrl !== undefined && change.proposalUrl !== current.proposalUrl) {
    set.proposalUrl = change.proposalUrl;
    log.push({ type: "proposals_linked", data: { number: current.number, from: current.proposalUrl, to: change.proposalUrl } });
  }

  if (log.length === 0) return toIssueDto(current);

  // Without a `version` (a request that only sets `jiraKey` / `proposalUrl`) the write is not conditional.
  const [row] = await getDb()
    .update(issues)
    .set({ ...set, version: sql`${issues.version} + 1` })
    .where(and(eq(issues.id, current.id), change.version === undefined ? undefined : eq(issues.version, change.version)))
    .returning();
  if (!row) throw conflict(await findIssue(project.id, number));
  await logEvents(project, row, log, by);
  // A linked issue that becomes open on a platform (linked, accepted, reopened, also-on, restored) turns that
  // feature's Not checked / Works into Has issues there (SPEC §8.1). Plain edits don't, so a "Works anyway" sticks.
  const opened =
    change.featureId !== undefined || change.alsoOn !== undefined || change.restore !== undefined || change.status === "open";
  if (opened && row.featureId && !row.deletedAt) await syncHasIssues(project.id, [row.featureId], by ?? "api");
  // Visual facts follow the position (SPEC §9.4): re-measure after a move (or a platform added/removed or restore).
  const moved = log.some((l) => l.type === "issue_moved" || l.type === "issue_restored") || change.alsoOn !== undefined || change.removeFrom !== undefined;
  if (row.target === "build" && moved) remeasureLater([row.id]);
  return toIssueDto({ ...row, screenKey: current.screenKey, replyCount: current.replyCount, buildPlatform: current.buildPlatform, duplicates: current.duplicates });
}

/**
 * B13 bulk "Confirm severity" (link holder, SPEC §2/§4): confirms the severity of the given live, non-suggested
 * issues that aren't confirmed yet. Returns the numbers it confirmed (others are skipped silently).
 */
export async function confirmSeverities(project: Project, numbers: readonly number[], by: string | null): Promise<number[]> {
  const author = requireName(by);
  const rows = await getDb()
    .update(issues)
    .set({ severityConfirmedAt: new Date(), severityConfirmedBy: author, version: sql`${issues.version} + 1` })
    .where(
      and(
        eq(issues.projectId, project.id),
        inArray(issues.number, [...numbers]),
        isNull(issues.deletedAt),
        isNull(issues.severityConfirmedAt),
        sql`${issues.status} <> 'suggested'`,
      ),
    )
    .returning({ id: issues.id, screenId: issues.screenId, number: issues.number });
  if (rows.length > 0) {
    await getDb()
      .insert(events)
      .values(
        rows.map((r) => ({
          projectId: project.id,
          issueId: r.id,
          screenId: r.screenId,
          type: "issue_edited" as const,
          by: author,
          data: { from: { severityConfirmed: false }, to: { severityConfirmed: true }, bulk: true },
        })),
      );
  }
  return rows.map((r) => r.number).sort((a, b) => a - b);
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

/**
 * B19: write-back of proposal links (Paste from Claude `SNAG-n → proposal <url>`): sets `proposalUrl` on live issues and
 * logs one `proposals_linked` event `{count, urls}`. Unchanged links are skipped. Not an edit of the issue's content, but
 * it bumps `version` like a Jira key. Unknown numbers come back in `missing`.
 */
export async function setProposalLinks(
  project: Project,
  links: Record<string, string>,
  by: string | null,
): Promise<{ updated: { number: number; proposalUrl: string }[]; unchanged: number[]; missing: number[] }> {
  const wanted = Object.entries(links).map(([n, url]) => ({ number: Number(n), url }));
  const payload = JSON.stringify(Object.fromEntries(wanted.map((w) => [String(w.number), w.url])));
  const live = await getDb().execute<{ number: number; proposal_url: string | null }>(sql`
    select ${issues.number} as number, ${issues.proposalUrl} as proposal_url from ${issues}
    where ${issues.projectId} = ${project.id} and ${issues.deletedAt} is null
      and ${issues.number} in (select key::int from jsonb_each_text(${payload}::jsonb))
      and exists (select 1 from ${screens} where ${screens.id} = ${issues.screenId} and ${screens.deletedAt} is null)`);
  const found = new Map(live.rows.map((r) => [Number(r.number), r.proposal_url]));
  const unchanged = wanted.filter((w) => found.has(w.number) && found.get(w.number) === w.url).map((w) => w.number);
  const todo = wanted.filter((w) => found.has(w.number) && found.get(w.number) !== w.url);
  const missing = wanted.filter((w) => !found.has(w.number)).map((w) => w.number);
  let updated: { number: number; proposalUrl: string }[] = [];
  if (todo.length > 0) {
    const set = JSON.stringify(Object.fromEntries(todo.map((w) => [String(w.number), w.url])));
    const result = await getDb().execute<{ number: number; proposal_url: string }>(sql`
      update ${issues} set proposal_url = v.value, version = ${issues.version} + 1, updated_at = now()
      from jsonb_each_text(${set}::jsonb) as v(key, value)
      where ${issues.projectId} = ${project.id} and ${issues.deletedAt} is null and ${issues.number} = v.key::int
      returning ${issues.number} as number, ${issues.proposalUrl} as proposal_url`);
    updated = result.rows.map((r) => ({ number: Number(r.number), proposalUrl: r.proposal_url })).sort((a, b) => a.number - b.number);
  }
  if (updated.length > 0) {
    await getDb().insert(events).values({
      projectId: project.id,
      type: "proposals_linked",
      by,
      data: { count: updated.length, urls: Object.fromEntries(updated.map((u) => [String(u.number), u.proposalUrl])) },
    });
  }
  return { updated, unchanged: unchanged.sort((a, b) => a - b), missing: missing.sort((a, b) => a - b) };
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
  return toIssueDto({ ...row, screenKey: current.screenKey, replyCount: current.replyCount, buildPlatform: current.buildPlatform, duplicates: current.duplicates });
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
 * Re-check "Still there" on one platform (SPEC §5): sets that platform's `lastConfirmedRound = currentRound`
 * on an issue open there from an earlier round. ("Fixed" is the normal open → resolved change on that platform.)
 * Logged as `issue_edited` with a `recheck` marker, since SPEC §4 has no event type of its own for it.
 */
export async function confirmStillThere(
  project: Project,
  number: number,
  version: number,
  wanted: Platform | undefined,
  by: string | null,
): Promise<IssueDto> {
  const current = await requireLiveIssue(project.id, number);
  if (current.version !== version) throw conflict(current);
  const keys = platformKeys(current.platformState);
  const platform = wanted ?? (keys.length === 1 ? keys[0] : requirePlatform(project, undefined));
  const entry = current.platformState[platform];
  if (!entry || entry.status !== "open" || current.roundCreated >= project.currentRound) {
    throw conflict(current, "This issue isn't waiting for a re-check — updated to the latest.");
  }
  if (entry.lastConfirmedRound === project.currentRound) return toIssueDto(current);
  const state: PlatformState = { ...current.platformState, [platform]: { ...entry, lastConfirmedRound: project.currentRound } };
  const [row] = await getDb()
    .update(issues)
    .set({ platformState: state, version: sql`${issues.version} + 1` })
    .where(and(eq(issues.id, current.id), eq(issues.version, version), isNull(issues.deletedAt)))
    .returning();
  if (!row) throw conflict(await findIssue(project.id, number));
  await logEvents(
    project,
    row,
    [
      {
        type: "issue_edited",
        data: {
          recheck: "still_there",
          platform,
          round: project.currentRound,
          from: { lastConfirmedRound: entry.lastConfirmedRound },
          to: { lastConfirmedRound: project.currentRound },
        },
      },
    ],
    by,
  );
  return toIssueDto({ ...row, screenKey: current.screenKey, replyCount: current.replyCount, buildPlatform: current.buildPlatform, duplicates: current.duplicates });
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
