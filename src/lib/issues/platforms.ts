import { canTransition, PLATFORMS, type IssueStatus, type Platform } from "@shared/constants";
import type { IssueGeometry } from "./types";

/**
 * Per-platform issue state (SPEC §4 `issues.platformState`, §5 per-platform statuses). Pure: used by the API,
 * stats, exports and the step view.
 */

/** Where the pin sits on one platform's build shot after it was dragged there (SPEC §6.2). */
export interface PlatformPlace extends IssueGeometry {
  buildShotId: string;
}

export interface PlatformEntry {
  status: IssueStatus;
  resolvedAt: string | null;
  resolvedBy: string | null;
  lastConfirmedRound: number | null;
  /** B13: the round the platform was resolved in (absent on issues resolved before B13). */
  resolvedRound?: number | null;
  place?: PlatformPlace | null;
}

/** Stored as jsonb; one key per platform the issue is on (at least one). */
export type PlatformState = Partial<Record<Platform, PlatformEntry>>;

export interface IssuePlatformDto extends PlatformEntry {
  platform: Platform;
  place: PlatformPlace | null;
}

export function newEntry(status: IssueStatus): PlatformEntry {
  return { status, resolvedAt: null, resolvedBy: null, lastConfirmedRound: null };
}

export function stateFor(platforms: readonly Platform[], status: IssueStatus): PlatformState {
  const out: PlatformState = {};
  for (const p of platforms) out[p] = newEntry(status);
  return out;
}

/** Platforms of a stored state, in UI order. */
export function platformKeys(state: PlatformState): Platform[] {
  return PLATFORMS.filter((p) => state[p] !== undefined);
}

/** SPEC §5 overall status: suggested > open > resolved > wont_fix. */
export function deriveStatus(statuses: readonly IssueStatus[]): IssueStatus {
  if (statuses.includes("suggested")) return "suggested";
  if (statuses.includes("open")) return "open";
  if (statuses.includes("resolved")) return "resolved";
  if (statuses.includes("wont_fix")) return "wont_fix";
  return "open";
}

export function deriveStateStatus(state: PlatformState): IssueStatus {
  return deriveStatus(platformKeys(state).map((p) => state[p]!.status));
}

export function toPlatformDtos(state: PlatformState): IssuePlatformDto[] {
  return platformKeys(state).map((p) => ({ ...state[p]!, place: state[p]!.place ?? null, platform: p }));
}

export function toPlatformState(list: readonly IssuePlatformDto[]): PlatformState {
  const out: PlatformState = {};
  for (const { platform, ...entry } of list) out[platform] = entry;
  return out;
}

/** Latest resolve over resolved platforms, when the issue is resolved overall (for exports / "Resolved by"). */
export function overallResolved(state: PlatformState): { resolvedAt: string | null; resolvedBy: string | null } {
  const resolved = platformKeys(state)
    .map((p) => state[p]!)
    .filter((e) => e.status === "resolved" && e.resolvedAt)
    .sort((a, b) => (a.resolvedAt! < b.resolvedAt! ? 1 : -1));
  if (deriveStateStatus(state) !== "resolved" || resolved.length === 0) return { resolvedAt: null, resolvedBy: null };
  return { resolvedAt: resolved[0].resolvedAt, resolvedBy: resolved[0].resolvedBy };
}

// ---------- reading an issue ----------

type WithPlatforms = { platforms: readonly IssuePlatformDto[] };

export function platformsOf(issue: WithPlatforms): Platform[] {
  return issue.platforms.map((p) => p.platform);
}

export function entryOn(issue: WithPlatforms, p: Platform): IssuePlatformDto | null {
  return issue.platforms.find((x) => x.platform === p) ?? null;
}

export function isOnPlatform(issue: WithPlatforms, p: Platform): boolean {
  return entryOn(issue, p) !== null;
}

/** The issue's status on one platform, or null when it isn't on it. */
export function statusOn(issue: WithPlatforms, p: Platform): IssueStatus | null {
  return entryOn(issue, p)?.status ?? null;
}

/** The issue as seen on one platform: `status` = that platform's status (step view, re-check). */
export function viewOn<T extends WithPlatforms & { status: IssueStatus }>(issue: T, p: Platform): T {
  const s = statusOn(issue, p);
  return s === null || s === issue.status ? issue : { ...issue, status: s };
}

// ---------- changing an issue ----------

export type PlatformChange =
  | { ok: true; state: PlatformState; changed: { platform: Platform; from: IssueStatus; to: IssueStatus }[] }
  | { ok: false; message: string };

/**
 * Status change on one platform, or (platform = null) on every platform where SPEC §5 allows it. A platform
 * already in `to` is left alone; nothing allowed → error (409).
 */
export function setPlatformStatus(
  state: PlatformState,
  platform: Platform | null,
  to: IssueStatus,
  by: string,
  now: string,
  /** B13: current round, stored as `resolvedRound` when a platform is resolved. */
  round?: number,
): PlatformChange {
  const keys = platform ? [platform] : platformKeys(state);
  if (platform && !state[platform]) return { ok: false, message: `This issue isn't on ${platform}.` };
  const next: PlatformState = { ...state };
  const changed: { platform: Platform; from: IssueStatus; to: IssueStatus }[] = [];
  for (const p of keys) {
    const e = state[p]!;
    if (e.status === to) continue;
    if (!canTransition(e.status, to)) {
      if (platform) return { ok: false, message: `An issue can't go from ${e.status} to ${to}.` };
      continue;
    }
    next[p] = {
      ...e,
      status: to,
      resolvedAt: to === "resolved" ? now : null,
      resolvedBy: to === "resolved" ? by : null,
      resolvedRound: to === "resolved" ? (round ?? null) : null,
    };
    changed.push({ platform: p, from: e.status, to });
  }
  if (changed.length === 0 && !keys.every((p) => state[p]!.status === to)) {
    return { ok: false, message: `An issue can't go from ${deriveStateStatus(state)} to ${to}.` };
  }
  return { ok: true, state: next, changed };
}

/** "Also on <platform>": adds it as open (suggested while the issue is a suggestion). */
export function addPlatform(state: PlatformState, p: Platform): PlatformState {
  if (state[p]) return state;
  return { ...state, [p]: newEntry(deriveStateStatus(state) === "suggested" ? "suggested" : "open") };
}

/** "Remove from <platform>": allowed while another platform remains. */
export function removePlatform(state: PlatformState, p: Platform): PlatformState | null {
  if (!state[p] || platformKeys(state).length < 2) return null;
  const next = { ...state };
  delete next[p];
  return next;
}

// ---------- placement on build shots ----------

export interface Placement {
  /** The build shot it is drawn on (null = no shot to draw on). */
  buildShotId: string | null;
  geometry: IssueGeometry;
  /** True when the pin uses its own position on this platform. */
  own: boolean;
}

type PlaceFields = WithPlatforms & {
  target: "design" | "build";
  buildShotId: string | null;
  buildPlatform: Platform | null;
  x: number;
  y: number;
  w: number | null;
  h: number | null;
};

/**
 * Where a build issue sits on platform `p` (SPEC §6.2): on the platform it was created on, its own shot and
 * position; on the other platform, the place it was dragged to, else the same relative position on that
 * platform's current shot. Design issues: the design position.
 */
export function placeOn(issue: PlaceFields, p: Platform, currentShotId: string | null): Placement {
  const base = { x: issue.x, y: issue.y, w: issue.w, h: issue.h };
  if (issue.target === "design") return { buildShotId: null, geometry: base, own: true };
  if (issue.buildPlatform === p || issue.buildPlatform === null) {
    return { buildShotId: issue.buildPlatform === p ? issue.buildShotId : null, geometry: base, own: true };
  }
  const place = entryOn(issue, p)?.place ?? null;
  if (place) return { buildShotId: place.buildShotId, geometry: { x: place.x, y: place.y, w: place.w, h: place.h }, own: true };
  return { buildShotId: currentShotId, geometry: base, own: false };
}

/** Parses `?platform=` (and similar) values. */
export function parsePlatform(v: string | null | undefined): Platform | null {
  return v === "ios" || v === "android" ? v : null;
}

/** The platform to show: wanted if enabled, else the first enabled one. */
export function pickPlatform(enabled: readonly Platform[], wanted: Platform | null | undefined): Platform {
  if (wanted && enabled.includes(wanted)) return wanted;
  return enabled[0] ?? "ios";
}

/**
 * B13 compact progress (SPEC §6.2): platforms where the issue is fixed, and those where the fix landed in a later
 * round than the one the issue was found in (re-check "Fixed" or a later-round resolve) = verified.
 */
export function issueProgress(state: PlatformState, roundCreated: number): { fixed: Platform[]; verified: Platform[] } {
  const fixed = platformKeys(state).filter((p) => state[p]!.status === "resolved");
  return { fixed, verified: fixed.filter((p) => (state[p]!.resolvedRound ?? 0) > roundCreated) };
}
