"use client";

import { nameFromDescription } from "@/lib/issues/element-name";
import type { IssueElement } from "@shared/element";
import type { ExpectedSpecs } from "@shared/expected-specs";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import useSWR, { preload } from "swr";
import { PLATFORM_LABEL, POLL_INTERVAL_MS, UNDO_TOAST_MS, type AutoDataField, type IssueStatus, type IssueType, type Platform, type Severity } from "@shared/constants";
import { ApiRequestError, getJson, postJson, requestJson } from "@/lib/api-client";
import { applyChange, movesPlace, type IssueChange } from "@/lib/issues/optimistic";
import { entryOn, newEntry, statusOn } from "@/lib/issues/platforms";
import { STATUS_LABEL } from "@/lib/issues/rules";
import type { CreateIssueBody } from "@/lib/issues/schemas";
import { issuePath, type IssueDto, type IssueGeometry } from "@/lib/issues/types";

export const CONFLICT_MESSAGE = "Someone else changed this — updated to the latest";

export function screenIssuesKey(slug: string, screenKey: string): string {
  return `/api/p/${slug}/issues?screen=${encodeURIComponent(screenKey)}`;
}

const fetchIssues = (url: string) => getJson<{ issues: IssueDto[] }>(url).then((r) => r.issues);

export function preloadScreenIssues(slug: string, screenKey: string): void {
  void preload(screenIssuesKey(slug, screenKey), fetchIssues).catch(() => undefined);
}

/** Thrown after a 409: the row is already refreshed and the toast shown; forms keep their text. */
export class IssueConflictError extends Error {
  constructor() {
    super(CONFLICT_MESSAGE);
    this.name = "IssueConflictError";
  }
}

type Row = { issue: IssueDto };
type ListFn = (list: IssueDto[]) => IssueDto[];

const upsert = (row: IssueDto): ListFn => (list) =>
  list.some((i) => i.id === row.id) ? list.map((i) => (i.id === row.id ? row : i)) : [...list, row];
const drop = (id: string): ListFn => (list) => list.filter((i) => i.id !== id);

let tempSeq = 0;

/**
 * One screen's issues (SPEC §6.2): SWR with 10 s polling, optimistic writes with rollback, 409 →
 * refresh to the latest + toast, Undo toasts for move / status / delete.
 */
export function useScreenIssues(slug: string, screenKey: string | null, fallback: IssueDto[] | undefined) {
  const key = screenKey ? screenIssuesKey(slug, screenKey) : null;
  const { data, mutate } = useSWR(key, fetchIssues, {
    fallbackData: fallback,
    refreshInterval: POLL_INTERVAL_MS,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    revalidateOnMount: fallback === undefined,
  });
  const issues = useMemo(() => data ?? [], [data]);

  // `fallbackData` isn't in the SWR cache: optimistic updaters fall back to what is rendered.
  const latest = useRef(issues);
  useEffect(() => {
    latest.current = issues;
  }, [issues]);

  const apply = useCallback((fn: ListFn) => void mutate((cur) => fn(cur ?? latest.current), { revalidate: false }), [mutate]);
  const current = useCallback((id: string) => latest.current.find((i) => i.id === id) ?? null, []);

  /** Last row the server returned per issue: newer than `latest` until SWR re-renders. */
  const saved = useRef(new Map<string, IssueDto>());
  /** Edits of one issue go out one after another, so a quick second edit (1 then E) sends the new version, not a stale one. */
  const queue = useRef(new Map<string, Promise<unknown>>());

  /** Optimistic write: `optimistic` null removes the row. Handles 409 / 404 / errors (rethrows). */
  const write = useCallback(
    async (issue: IssueDto, optimistic: IssueDto | null, request: () => Promise<Row>): Promise<IssueDto> => {
      const before = current(issue.id) ?? issue;
      apply(optimistic ? upsert(optimistic) : drop(issue.id));
      try {
        const { issue: row } = await request();
        saved.current.set(row.id, row);
        apply(optimistic ? upsert(row) : drop(issue.id));
        return row;
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 409) {
          const body = err.body as { error?: { latest?: IssueDto | null; message?: string } } | null;
          const fresh = body?.error?.latest ?? null;
          apply(fresh ? upsert(fresh) : drop(issue.id));
          const message = body?.error?.message ?? "";
          toast.warning(message.startsWith("Someone else") || !message ? CONFLICT_MESSAGE : message);
          throw new IssueConflictError();
        }
        if (err instanceof ApiRequestError && err.status === 404) {
          apply(drop(issue.id));
          toast.error(err.message);
          throw err;
        }
        apply(upsert(before));
        toast.error(err instanceof Error && err.message ? err.message : "Couldn't save. Try again.");
        throw err;
      }
    },
    [apply, current],
  );

  const patch = useCallback(
    (issue: IssueDto, change: IssueChange) => {
      const send = () => {
        const shown = current(issue.id) ?? issue;
        const server = saved.current.get(issue.id);
        const before = server && server.version > shown.version ? server : shown;
        const optimistic = applyChange(before, change, "", new Date().toISOString());
        return write(issue, optimistic, () =>
          requestJson<Row>("PATCH", issuePath(slug, issue.number), { version: before.version, ...change }),
        );
      };
      const prev = queue.current.get(issue.id);
      const run = prev ? prev.then(send) : send();
      const settled = run.catch(() => undefined);
      queue.current.set(issue.id, settled);
      void settled.then(() => {
        if (queue.current.get(issue.id) === settled) queue.current.delete(issue.id);
      });
      return run;
    },
    [current, slug, write],
  );

  /** Creates an issue; shows it at once (number pending) and replaces it with the saved row. */
  const create = useCallback(
    async (body: CreateIssueBody, authorName: string): Promise<IssueDto> => {
      const now = new Date().toISOString();
      const platform: Platform = body.platform ?? "ios";
      const temp: IssueDto = {
        id: `temp-${++tempSeq}`,
        number: 0,
        screenKey: body.screenKey,
        target: body.target,
        buildShotId: body.buildShotId ?? null,
        buildPlatform: body.target === "build" ? platform : null,
        shape: body.shape,
        x: body.x,
        y: body.y,
        w: body.w ?? null,
        h: body.h ?? null,
        elementName: body.elementName ?? body.element?.name.slice(0, 60) ?? nameFromDescription(body.body),
        body: body.body,
        severity: body.severity,
        status: "open",
        platforms: [{ platform, ...newEntry("open"), place: null }],
        source: "human",
        roundCreated: 0,
        jiraKey: null,
        proposalUrl: null,
        assignee: null,
        type: body.type ?? null,
        expectedSpecs: body.expectedSpecs ?? null,
        element: body.element ?? null,
        visualFacts: null,
        featureId: body.featureId ?? null,
        autoData: null,
        duplicateOf: null,
        duplicates: [],
        lastSentAt: null,
        lastSentTo: null,
        severityConfirmed: true,
        progress: { fixed: [], verified: [] },
        authorName,
        createdAt: now,
        updatedAt: now,
        version: 1,
        replyCount: 0,
      };
      apply(upsert(temp));
      try {
        const { issue } = await postJson<Row>(`/api/p/${slug}/issues`, body);
        apply((list) => upsert(issue)(drop(temp.id)(list)));
        return issue;
      } catch (err) {
        apply(drop(temp.id));
        toast.error(err instanceof Error && err.message ? err.message : "Couldn't save the comment. Try again.");
        throw err;
      }
    },
    [apply, slug],
  );

  /**
   * Moves a pin/box. On a build issue's other platform (`platform` + the shot it is drawn on) only that platform's
   * place changes (SPEC §6.2); otherwise the issue's own position.
   */
  const move = useCallback(
    async (issue: IssueDto, geometry: IssueGeometry, at?: { platform: Platform; buildShotId: string | null; from: IssueGeometry }) => {
      const own = at && movesPlace(issue, at.platform) && at.buildShotId;
      const from: IssueGeometry = own ? at.from : { x: issue.x, y: issue.y, w: issue.w, h: issue.h };
      const scope = own ? { platform: at.platform, buildShotId: at.buildShotId ?? undefined } : {};
      const row = await patch(issue, { geometry, ...scope });
      toast(`Moved #${issue.number}`, {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Undo",
          onClick: () => {
            const now = current(row.id);
            if (now) void patch(now, { geometry: from, ...scope }).catch(() => undefined);
          },
        },
      });
    },
    [current, patch],
  );

  /** Status on one platform (`platform` null = every platform, e.g. accepting a suggestion). Undo puts it back. */
  const setStatus = useCallback(
    async (issue: IssueDto, status: IssueStatus, platform: Platform | null = null) => {
      const from = (platform ? statusOn(issue, platform) : null) ?? issue.status;
      const scope = platform ? { platform } : {};
      const row = await patch(issue, { status, ...scope });
      if (from === "suggested") return;
      const where = platform && issue.platforms.length > 1 ? ` on ${PLATFORM_LABEL[platform]}` : "";
      toast(`#${issue.number} · ${STATUS_LABEL[status]}${where}`, {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Undo",
          onClick: () => {
            const now = current(row.id);
            if (now) void patch(now, { status: from, ...scope }).catch(() => undefined);
          },
        },
      });
    },
    [current, patch],
  );

  /** "Also on <platform>" (open there). */
  const alsoOn = useCallback(
    async (issue: IssueDto, platform: Platform) => {
      await patch(issue, { alsoOn: platform });
      toast.success(`#${issue.number} is also on ${PLATFORM_LABEL[platform]}`);
    },
    [patch],
  );

  /** "Remove from <platform>" with Undo (adds it back with the status it had). */
  const removeFrom = useCallback(
    async (issue: IssueDto, platform: Platform) => {
      const had = entryOn(issue, platform)?.status ?? "open";
      const row = await patch(issue, { removeFrom: platform });
      toast(`Removed #${issue.number} from ${PLATFORM_LABEL[platform]}`, {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Undo",
          onClick: () => {
            const now = current(row.id);
            if (!now) return;
            void patch(now, { alsoOn: platform })
              .then((back) => (had !== "open" && had !== "suggested" ? patch(back, { status: had, platform }) : back))
              .catch(() => undefined);
          },
        },
      });
    },
    [current, patch],
  );

  const setAssignee = useCallback((issue: IssueDto, assignee: string | null) => patch(issue, { assignee }), [patch]);

  /** Re-check "Still there" on one platform: confirms the issue in `round` (optimistic, rolls back on error). */
  const stillThere = useCallback(
    (issue: IssueDto, round: number, platform: Platform) => {
      const before = current(issue.id) ?? issue;
      const optimistic: IssueDto = {
        ...before,
        platforms: before.platforms.map((p) => (p.platform === platform ? { ...p, lastConfirmedRound: round } : p)),
      };
      return write(issue, optimistic, () =>
        postJson<Row>(`${issuePath(slug, issue.number)}/still-there`, { version: before.version, platform }),
      );
    },
    [current, slug, write],
  );

  /** "Mark as duplicate of #n" / "Not a duplicate" (SPEC §6.2), with Undo. */
  const markDuplicate = useCallback(
    async (issue: IssueDto, duplicateOf: number | null) => {
      const from = issue.duplicateOf;
      const row = await patch(issue, { duplicateOf });
      toast(duplicateOf === null ? `#${issue.number} is no longer a duplicate` : `#${issue.number} is a duplicate of #${duplicateOf} — it no longer counts`, {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Undo",
          onClick: () => {
            const now = current(row.id);
            if (now) void patch(now, { duplicateOf: from }).catch(() => undefined);
          },
        },
      });
    },
    [current, patch],
  );
  // A person picking a severity confirms it (SPEC §4); Confirm severity keeps Claude's.
  const setSeverity = useCallback((issue: IssueDto, severity: Severity) => patch(issue, { severity, severityConfirmed: true }), [patch]);
  const confirmSeverity = useCallback((issue: IssueDto) => patch(issue, { severityConfirmed: true }), [patch]);
  const setType = useCallback((issue: IssueDto, type: IssueType | null) => patch(issue, { type }), [patch]);
  const setFeature = useCallback((issue: IssueDto, featureId: string | null) => patch(issue, { featureId }), [patch]);

  /** B19 (team): removes the proposal link; Undo puts it back. */
  const removeProposal = useCallback(
    async (issue: IssueDto) => {
      const before = issue.proposalUrl;
      const row = await patch(issue, { proposalUrl: null });
      if (before) {
        toast(`Proposal link removed from #${issue.number}`, {
          duration: UNDO_TOAST_MS,
          action: {
            label: "Undo",
            onClick: () => {
              const now = current(row.id);
              if (now) void patch(now, { proposalUrl: before }).catch(() => undefined);
            },
          },
        });
      }
      return row;
    },
    [current, patch],
  );

  const edit = useCallback(
    (issue: IssueDto, fields: { elementName?: string; body?: string; element?: IssueElement | null; expectedSpecs?: ExpectedSpecs | null }) =>
      patch(issue, fields),
    [patch],
  );

  /** B17: attach / remove the Expected (Undo puts the old value back). */
  const setExpected = useCallback(
    async (issue: IssueDto, expectedSpecs: ExpectedSpecs | null) => {
      const before = issue.expectedSpecs;
      const row = await patch(issue, { expectedSpecs });
      if (expectedSpecs === null && before) {
        toast(`Expected removed from #${issue.number}`, {
          duration: UNDO_TOAST_MS,
          action: {
            label: "Undo",
            onClick: () => {
              const now = current(row.id);
              if (now) void patch(now, { expectedSpecs: before }).catch(() => undefined);
            },
          },
        });
      }
      return row;
    },
    [current, patch],
  );
  /** B17: a person keeps an auto-attached value (SPEC §6.2 Auto data). */
  const confirmAuto = useCallback(
    async (issue: IssueDto, field: AutoDataField) => {
      const row = await patch(issue, { confirmAuto: field });
      toast(field === "expected" ? `Expected confirmed on #${issue.number}` : `Feature link confirmed on #${issue.number}`);
      return row;
    },
    [patch],
  );

  const restore = useCallback(
    async (deleted: IssueDto) => {
      try {
        const { issue } = await requestJson<Row>("PATCH", issuePath(slug, deleted.number), { version: deleted.version, restore: true });
        apply(upsert(issue));
        toast.success(`Restored #${issue.number}`);
      } catch (err) {
        toast.error(err instanceof Error && err.message ? err.message : "Couldn't undo. Try again.");
      }
    },
    [apply, slug],
  );

  /** Soft delete (or reject a suggestion) with an Undo toast that restores it. */
  const remove = useCallback(
    async (issue: IssueDto, how: "delete" | "reject" = "delete") => {
      const before = current(issue.id) ?? issue;
      const request =
        how === "reject"
          ? () => postJson<Row>(`${issuePath(slug, issue.number)}/reject`, { version: before.version })
          : () => requestJson<Row>("DELETE", issuePath(slug, issue.number), { version: before.version });
      const pending = write(issue, null, request);
      toast(how === "reject" ? `Rejected #${issue.number}` : `Deleted #${issue.number}`, {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Undo",
          onClick: () => {
            void pending.then(restore, () => undefined);
          },
        },
      });
      await pending;
    },
    [current, restore, slug, write],
  );

  const accept = useCallback(
    (issue: IssueDto) => {
      const before = current(issue.id) ?? issue;
      return write(issue, applyChange(before, { status: "open" }, "", new Date().toISOString()), () =>
        postJson<Row>(`${issuePath(slug, issue.number)}/accept`, { version: before.version }),
      );
    },
    [current, slug, write],
  );

  /** Replace one row with fresher data (e.g. from the thread poll). */
  const refreshRow = useCallback((row: IssueDto) => apply(upsert(row)), [apply]);

  /** One more reply on the row (after a reply is sent). */
  const bumpReplies = useCallback(
    (id: string) => apply((list) => list.map((i) => (i.id === id ? { ...i, replyCount: i.replyCount + 1 } : i))),
    [apply],
  );

  return {
    issues,
    loaded: data !== undefined,
    create,
    move,
    setStatus,
    alsoOn,
    removeFrom,
    setAssignee,
    stillThere,
    setSeverity,
    confirmSeverity,
    markDuplicate,
    setFeature,
    removeProposal,
    setType,
    edit,
    setExpected,
    confirmAuto,
    remove,
    accept,
    refreshRow,
    bumpReplies,
    revalidate: () => void mutate(),
  };
}

export type ScreenIssues = ReturnType<typeof useScreenIssues>;
