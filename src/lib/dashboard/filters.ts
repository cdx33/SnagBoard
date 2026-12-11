import { ISSUE_SOURCES, ISSUE_TYPES, LIMITS, PLATFORMS, SEVERITIES, type IssueSource, type IssueType, type Platform, type Severity } from "@shared/constants";
import { isNewThisRound, isNotRechecked, isPersisting, roundView, type RoundFields } from "@/lib/issues/rules";
import type { ListIssuesQuery } from "@/lib/issues/schemas";
import type { IssueDto } from "@/lib/issues/types";

/**
 * Dashboard issue-list filters (SPEC §8). They live in the URL query so a copied link shows the same
 * list. The API filters (status, severity, category, round, source, hasJira) are the SPEC §9 ones;
 * `group` and `q` are applied on top, here.
 */

export const DASHBOARD_STATUSES = ["open", "resolved", "wont_fix", "suggested", "all"] as const;
export type DashboardStatus = (typeof DASHBOARD_STATUSES)[number];

export const DASHBOARD_GROUPS = ["persisting", "not_rechecked", "new"] as const;
export type DashboardGroup = (typeof DASHBOARD_GROUPS)[number];

export const GROUP_LABEL: Record<DashboardGroup, string> = {
  persisting: "Persisting",
  not_rechecked: "Not re-checked yet",
  new: "New this round",
};

/**
 * B13 triage views (SPEC §8.4): open P1/P2 with an unconfirmed severity, or open issues not handed off yet.
 * B17: issues with unconfirmed auto data (Expected / feature attached automatically before B17).
 */
export const DASHBOARD_TRIAGE = ["unconfirmed", "not_sent", "auto"] as const;
export type DashboardTriage = (typeof DASHBOARD_TRIAGE)[number];

export const TRIAGE_LABEL: Record<DashboardTriage, string> = {
  unconfirmed: "P1/P2 to confirm",
  not_sent: "Not handed off",
  auto: "Unconfirmed auto data",
};

export interface DashboardFilters {
  status: DashboardStatus;
  severity: Severity | null;
  /** Issue type; `none` = issues without one. */
  type: IssueType | "none" | null;
  /** Category key. */
  category: string | null;
  round: number | null;
  source: IssueSource | null;
  hasJira: boolean | null;
  /** With `status`, that platform's status is matched (SPEC §9). */
  platform: Platform | null;
  /** Assignee name (the "Mine" button fills in your own). */
  assignee: string | null;
  /** Feature key (SPEC §8: set from the Features page); `none` = issues without a feature. */
  feature: string | null;
  group: DashboardGroup | null;
  triage: DashboardTriage | null;
  q: string;
}

export const DEFAULT_FILTERS: DashboardFilters = {
  status: "open",
  severity: null,
  type: null,
  category: null,
  round: null,
  source: null,
  hasJira: null,
  platform: null,
  assignee: null,
  feature: null,
  group: null,
  triage: null,
  q: "",
};

type Params = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
const oneOf = <T extends string>(list: readonly T[], v: string | undefined): T | null => (v !== undefined && (list as readonly string[]).includes(v) ? (v as T) : null);

/** Lenient: an unknown or malformed value is ignored (a shared link never errors). */
export function parseDashboardFilters(params: Params): DashboardFilters {
  const round = Number(first(params.round));
  const jira = first(params.hasJira);
  return {
    status: oneOf(DASHBOARD_STATUSES, first(params.status)) ?? DEFAULT_FILTERS.status,
    severity: oneOf(SEVERITIES, first(params.severity)),
    type: oneOf([...ISSUE_TYPES, "none"] as const, first(params.type)),
    category: first(params.category)?.slice(0, 200) || null,
    round: Number.isInteger(round) && round > 0 && round < 10_000 ? round : null,
    source: oneOf(ISSUE_SOURCES, first(params.source)),
    hasJira: jira === "true" ? true : jira === "false" ? false : null,
    platform: oneOf(PLATFORMS, first(params.platform)),
    assignee: first(params.assignee)?.trim().slice(0, LIMITS.assignee.max) || null,
    feature: /^[a-z0-9-]{1,80}$/.test(first(params.feature) ?? "") ? first(params.feature)! : null,
    group: oneOf(DASHBOARD_GROUPS, first(params.group)),
    triage: oneOf(DASHBOARD_TRIAGE, first(params.triage)),
    q: (first(params.q) ?? "").trim().slice(0, 100),
  };
}

/** Query string for the filters; defaults are left out. */
export function filtersToSearch(f: DashboardFilters): string {
  const p = new URLSearchParams();
  if (f.status !== DEFAULT_FILTERS.status) p.set("status", f.status);
  if (f.severity) p.set("severity", f.severity);
  if (f.type) p.set("type", f.type);
  if (f.category) p.set("category", f.category);
  if (f.round) p.set("round", String(f.round));
  if (f.source) p.set("source", f.source);
  if (f.hasJira !== null) p.set("hasJira", String(f.hasJira));
  if (f.platform) p.set("platform", f.platform);
  if (f.assignee) p.set("assignee", f.assignee);
  if (f.feature) p.set("feature", f.feature);
  if (f.group) p.set("group", f.group);
  if (f.triage) p.set("triage", f.triage);
  if (f.q) p.set("q", f.q);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function dashboardHref(slug: string, change: Partial<DashboardFilters> = {}, hash = "issues"): string {
  return `/p/${slug}/dashboard${filtersToSearch({ ...DEFAULT_FILTERS, ...change })}${hash ? `#${hash}` : ""}`;
}

export function hasActiveFilters(f: DashboardFilters): boolean {
  return filtersToSearch(f) !== "";
}

/** The SPEC §9 filters for `listIssues`. */
export function toApiQuery(f: DashboardFilters): ListIssuesQuery {
  return {
    status: f.status === "all" ? "all" : [f.status],
    severity: f.severity ? [f.severity] : undefined,
    type: f.type ? [f.type] : undefined,
    category: f.category ?? undefined,
    round: f.round ?? undefined,
    source: f.source ?? undefined,
    hasJira: f.hasJira ?? undefined,
    platform: f.platform ?? undefined,
    assignee: f.assignee ?? undefined,
    feature: f.feature ? [f.feature] : undefined,
    confirmed: f.triage === "unconfirmed" ? false : undefined,
    autoData: f.triage === "auto" ? true : undefined,
  };
}

/** B13 triage view test on one issue (the API already narrowed `unconfirmed` to unconfirmed severities). */
export function matchesTriage(i: Pick<IssueDto, "severity" | "severityConfirmed" | "jiraKey" | "proposalUrl" | "lastSentTo" | "autoData">, t: DashboardTriage): boolean {
  if (t === "unconfirmed") return !i.severityConfirmed && i.severity !== "P3";
  if (t === "auto") return hasAutoData(i);
  return i.jiraKey === null && i.proposalUrl === null && i.lastSentTo === null;
}

export interface IssueRowContext {
  screenName: string;
  stateLabel: string | null;
}

const GROUP_TEST: Record<DashboardGroup, (v: RoundFields, round: number) => boolean> = {
  persisting: isPersisting,
  not_rechecked: isNotRechecked,
  new: isNewThisRound,
};

/**
 * `group` and the search box, on top of what the API already filtered. A group matches when it holds on the
 * filter's platform, or on any enabled platform (SPEC §5: counted once).
 */
export function applyDashboardFilters(
  list: readonly IssueDto[],
  f: DashboardFilters,
  round: number,
  platforms: readonly Platform[],
  context: (issue: IssueDto) => IssueRowContext | undefined,
): IssueDto[] {
  const q = f.q.toLowerCase().replace(/^#/, "");
  const scope = f.platform ? [f.platform] : platforms;
  return list.filter((i) => {
    if (f.triage && !matchesTriage(i, f.triage)) return false;
    if (f.group) {
      const test = GROUP_TEST[f.group];
      if (!scope.some((p) => {
        const v = roundView(i, p);
        return v !== null && test(v, round);
      })) return false;
    }
    if (!q) return true;
    const c = context(i);
    const hay = [String(i.number), i.elementName, i.body, i.jiraKey ?? "", i.authorName, i.assignee ?? "", c?.screenName ?? "", c?.stateLabel ?? ""];
    return hay.some((h) => h.toLowerCase().includes(q));
  });
}

/** B17: the issue still has auto data a person hasn't confirmed or removed. */
export function hasAutoData(i: Pick<IssueDto, "autoData">): boolean {
  return !!i.autoData && (i.autoData.expected === true || i.autoData.feature === true);
}
