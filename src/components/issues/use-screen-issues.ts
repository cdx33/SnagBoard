"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import useSWR, { preload } from "swr";
import { POLL_INTERVAL_MS, UNDO_TOAST_MS, type IssueStatus, type Severity } from "@shared/constants";
import { ApiRequestError, getJson, postJson, requestJson } from "@/lib/api-client";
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

  /** Optimistic write: `optimistic` null removes the row. Handles 409 / 404 / errors (rethrows). */
  const write = useCallback(
    async (issue: IssueDto, optimistic: IssueDto | null, request: () => Promise<Row>): Promise<IssueDto> => {
      const before = current(issue.id) ?? issue;
      apply(optimistic ? upsert(optimistic) : drop(issue.id));
      try {
        const { issue: row } = await request();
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
    (issue: IssueDto, change: Partial<Pick<IssueDto, "elementName" | "body" | "severity" | "status">> & { geometry?: IssueGeometry }) => {
      const before = current(issue.id) ?? issue;
      const { geometry, ...fields } = change;
      const optimistic: IssueDto = { ...before, ...fields, ...(geometry ?? {}) };
      return write(issue, optimistic, () =>
        requestJson<Row>("PATCH", issuePath(slug, issue.number), { version: before.version, ...change }),
      );
    },
    [current, slug, write],
  );

  /** Creates an issue; shows it at once (number pending) and replaces it with the saved row. */
  const create = useCallback(
    async (body: CreateIssueBody, authorName: string): Promise<IssueDto> => {
      const now = new Date().toISOString();
      const temp: IssueDto = {
        id: `temp-${++tempSeq}`,
        number: 0,
        screenKey: body.screenKey,
        target: body.target,
        buildShotId: body.buildShotId ?? null,
        shape: body.shape,
        x: body.x,
        y: body.y,
        w: body.w ?? null,
        h: body.h ?? null,
        elementName: body.elementName,
        body: body.body,
        severity: body.severity,
        status: "open",
        source: "human",
        roundCreated: 0,
        lastConfirmedRound: null,
        jiraKey: null,
        authorName,
        resolvedAt: null,
        resolvedBy: null,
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

  const move = useCallback(
    async (issue: IssueDto, geometry: IssueGeometry) => {
      const from: IssueGeometry = { x: issue.x, y: issue.y, w: issue.w, h: issue.h };
      const row = await patch(issue, { geometry });
      toast(`Moved #${issue.number}`, {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Undo",
          onClick: () => {
            const now = current(row.id);
            if (now) void patch(now, { geometry: from }).catch(() => undefined);
          },
        },
      });
    },
    [current, patch],
  );

  const setStatus = useCallback(
    async (issue: IssueDto, status: IssueStatus) => {
      const from = issue.status;
      const row = await patch(issue, { status });
      if (from === "suggested") return;
      toast(`#${issue.number} · ${STATUS_LABEL[status]}`, {
        duration: UNDO_TOAST_MS,
        action: {
          label: "Undo",
          onClick: () => {
            const now = current(row.id);
            if (now) void patch(now, { status: from }).catch(() => undefined);
          },
        },
      });
    },
    [current, patch],
  );

  /** Re-check "Still there": confirms the issue in `round` (optimistic, rolls back on error). */
  const stillThere = useCallback(
    (issue: IssueDto, round: number) => {
      const before = current(issue.id) ?? issue;
      return write(issue, { ...before, lastConfirmedRound: round }, () =>
        postJson<Row>(`${issuePath(slug, issue.number)}/still-there`, { version: before.version }),
      );
    },
    [current, slug, write],
  );

  const setSeverity = useCallback((issue: IssueDto, severity: Severity) => patch(issue, { severity }), [patch]);

  const edit = useCallback(
    (issue: IssueDto, fields: { elementName: string; body: string }) => patch(issue, fields),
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
      return write(issue, { ...before, status: "open" }, () =>
        postJson<Row>(`${issuePath(slug, issue.number)}/accept`, { version: before.version }),
      );
    },
    [current, slug, write],
  );

  /** Replace one row with fresher data (e.g. from the thread poll). */
  const refreshRow = useCallback((row: IssueDto) => apply(upsert(row)), [apply]);

  return { issues, loaded: data !== undefined, create, move, setStatus, stillThere, setSeverity, edit, remove, accept, refreshRow, revalidate: () => void mutate() };
}

export type ScreenIssues = ReturnType<typeof useScreenIssues>;
