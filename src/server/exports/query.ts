import "server-only";
import type { IssueStatus } from "@shared/constants";
import { listIssuesQuerySchema, searchParamsObject, type ListIssuesQuery } from "@/lib/issues/schemas";
import type { ExportFilter } from "@/lib/exports/types";
import { ApiError } from "../http";

/** Statuses an export may contain: suggestions are never exported (SPEC §5). */
const EXPORTABLE: IssueStatus[] = ["open", "resolved", "wont_fix"];

/** The shared filter parser of every export (SPEC §9): platform, `status` (default open), severity, type, category, round, source, hasJira, assignee, feature, numbers. */
export function parseExportFilter(params: URLSearchParams): ExportFilter & { screen?: string } {
  const parsed = listIssuesQuerySchema.safeParse(searchParamsObject(params));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiError("bad_request", `${first?.path.join(".") ?? "query"}: ${first?.message ?? "Invalid filter."}`);
  }
  const q = parsed.data;
  const status = q.status === undefined ? (["open"] as IssueStatus[]) : q.status === "all" ? EXPORTABLE : q.status.filter((s) => EXPORTABLE.includes(s));
  return {
    status,
    severity: q.severity?.length ? q.severity : null,
    type: q.type?.length ? q.type : null,
    category: q.category ?? null,
    round: q.round ?? null,
    source: q.source ?? null,
    hasJira: q.hasJira ?? null,
    platform: q.platform ?? null,
    assignee: q.assignee ?? null,
    feature: q.feature?.length ? q.feature : null,
    numbers: q.numbers ?? null,
    screen: q.screen,
  };
}

/** The `listIssues` query for a parsed filter. */
export function toListQuery(f: ExportFilter & { screen?: string }): ListIssuesQuery {
  return {
    screen: f.screen,
    status: f.status,
    severity: f.severity ?? undefined,
    type: f.type ?? undefined,
    category: f.category ?? undefined,
    round: f.round ?? undefined,
    source: f.source ?? undefined,
    hasJira: f.hasJira ?? undefined,
    platform: f.platform ?? undefined,
    assignee: f.assignee ?? undefined,
    feature: f.feature ?? undefined,
    numbers: f.numbers ?? undefined,
  };
}
