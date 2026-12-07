import type { IssueStatus, Platform } from "@shared/constants";
import type { Annotations } from "@shared/package-schema";
import type { AnnotatedElement } from "@shared/expected-specs";
import type { Point } from "@/lib/step/coords";
import { entryOn, placeOn } from "./platforms";
import type { IssueDto, IssueGeometry } from "./types";

/** Pure issue rules (SPEC §5, §6.2), shared by the API and the step view. */

// ---------- statuses ----------

export const STATUS_LABEL: Record<IssueStatus, string> = {
  suggested: "Suggested",
  open: "Open",
  resolved: "Resolved",
  wont_fix: "Won't fix",
};

/** How a marker is drawn: by severity while open, else by status. */
export type MarkerTone = "P1" | "P2" | "P3" | "resolved" | "wont_fix" | "suggested";

export function markerTone(issue: Pick<IssueDto, "status" | "severity">): MarkerTone {
  return issue.status === "open" ? issue.severity : issue.status;
}

// ---------- filters ----------

export type CanvasFilter = "all" | "open" | "mine";
export type ListFilter = "open" | "all" | "mine";

/** "Open" includes suggestions (they still need a decision). */
export function isActive(issue: Pick<IssueDto, "status">): boolean {
  return issue.status === "open" || issue.status === "suggested";
}

/** SPEC §6.2 "Mine": assigned to me, or created by me when nobody is assigned. */
export function isMine(issue: Pick<IssueDto, "authorName" | "assignee">, me: string | null): boolean {
  if (me === null) return false;
  const who = issue.assignee ?? issue.authorName;
  return who.toLowerCase() === me.toLowerCase();
}

export function matchesFilter(
  issue: Pick<IssueDto, "status" | "authorName" | "assignee">,
  filter: CanvasFilter | ListFilter,
  me: string | null,
): boolean {
  if (filter === "all") return true;
  if (filter === "open") return isActive(issue);
  return isMine(issue, me);
}

type PlaceIssue = Pick<IssueDto, "target" | "buildShotId" | "buildPlatform" | "platforms" | "x" | "y" | "w" | "h">;

/** A build issue that, on platform `p`, sits on a shot other than the current one: drawn only on that older shot. */
export function isOnOlderShot(issue: PlaceIssue, p: Platform, currentShotId: string | null): boolean {
  if (issue.target !== "build") return false;
  const place = placeOn(issue, p, currentShotId);
  return place.buildShotId !== currentShotId;
}

/** Whether the issue belongs on the given image of platform `p` (design, or exactly the build shot being shown). */
export function belongsTo(
  issue: PlaceIssue,
  target: "design" | "build",
  p: Platform,
  shownShotId: string | null,
  currentShotId: string | null,
): boolean {
  if (issue.target !== target || !entryOn(issue, p)) return false;
  return target === "design" || (shownShotId !== null && placeOn(issue, p, currentShotId).buildShotId === shownShotId);
}

export function firstLine(text: string, max = 90): string {
  const line = text.split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function newestFirst<T extends Pick<IssueDto, "number">>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => b.number - a.number);
}

// ---------- geometry ----------

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** True once a pointer moved further than `px` (8 px → box on create, 4 px → move). */
export function passedThreshold(dx: number, dy: number, px: number): boolean {
  return Math.hypot(dx, dy) > px;
}

/** Box from two normalised corner points (any drag direction), clamped to the image. */
export function boxFromPoints(a: Point, b: Point): IssueGeometry {
  const x1 = clamp(Math.min(a.x, b.x), 0, 1);
  const y1 = clamp(Math.min(a.y, b.y), 0, 1);
  const x2 = clamp(Math.max(a.x, b.x), 0, 1);
  const y2 = clamp(Math.max(a.y, b.y), 0, 1);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Moves a pin or box by a normalised delta; boxes stay fully inside the image. */
export function moveGeometry(g: IssueGeometry, dx: number, dy: number): IssueGeometry {
  const w = g.w ?? 0;
  const h = g.h ?? 0;
  return { ...g, x: clamp(g.x + dx, 0, 1 - w), y: clamp(g.y + dy, 0, 1 - h) };
}

export type Corner = "nw" | "ne" | "sw" | "se";

/**
 * Resizes a box by dragging one corner to `p` (normalised). The opposite corner stays put; the box
 * keeps at least `min` (normalised w/h) and never flips or leaves the image.
 */
export function resizeBox(g: IssueGeometry, corner: Corner, p: Point, min: { w: number; h: number }): IssueGeometry {
  const w = g.w ?? 0;
  const h = g.h ?? 0;
  let left = g.x;
  let top = g.y;
  let right = g.x + w;
  let bottom = g.y + h;
  if (corner === "nw" || corner === "sw") left = clamp(p.x, 0, right - min.w);
  else right = clamp(p.x, left + min.w, 1);
  if (corner === "nw" || corner === "ne") top = clamp(p.y, 0, bottom - min.h);
  else bottom = clamp(p.y, top + min.h, 1);
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export function sameGeometry(a: IssueGeometry, b: IssueGeometry): boolean {
  const eq = (m: number | null, n: number | null) => (m === null || n === null ? m === n : Math.abs(m - n) < 1e-6);
  return eq(a.x, b.x) && eq(a.y, b.y) && eq(a.w, b.w) && eq(a.h, b.h);
}

/** Centre of a pin/box (normalised). */
export function geometryCenter(g: IssueGeometry): Point {
  return { x: g.x + (g.w ?? 0) / 2, y: g.y + (g.h ?? 0) / 2 };
}

// ---------- element autocomplete (SPEC §6.2) ----------

export interface ElementSuggestion {
  label: string;
  /** Text content of a text layer, shown as a hint. */
  hint: string | null;
  /** True for text layers under the click point. */
  near: boolean;
  /** The annotated element it names (first one with that name); picking it sets the draft's Expected. */
  element: AnnotatedElement | null;
}

/**
 * Text layers whose box contains `p` (frame units), smallest first; then every other layer name on
 * the screen (text layers, then shapes), each name once.
 */
export function elementSuggestions(annotations: Annotations | null | undefined, p: Point | null): ElementSuggestion[] {
  if (!annotations) return [];
  const seen = new Set<string>();
  const out: ElementSuggestion[] = [];
  const add = (label: string, hint: string | null, near: boolean, element: AnnotatedElement) => {
    const name = label.trim();
    const key = name.toLowerCase();
    if (name.length < 2 || seen.has(key)) return;
    seen.add(key);
    out.push({ label: name.slice(0, 60), hint: hint && hint !== name ? hint : null, near, element });
  };
  if (p) {
    annotations.texts
      .map((t, index) => ({ t, index }))
      .filter(({ t }) => p.x >= t.box.x && p.x <= t.box.x + t.box.w && p.y >= t.box.y && p.y <= t.box.y + t.box.h)
      .sort((a, b) => a.t.box.w * a.t.box.h - b.t.box.w * b.t.box.h)
      .forEach(({ t, index }) => add(t.name, t.text, true, { kind: "text", index, box: t.box }));
  }
  annotations.texts.forEach((t, index) => add(t.name, t.text, false, { kind: "text", index, box: t.box }));
  annotations.layers.forEach((l, index) => add(l.name, null, false, { kind: "layer", index, box: l.box }));
  return out;
}

/** Suggestions matching what was typed: near ones first, then prefix matches, then substring. */
export function filterSuggestions(list: readonly ElementSuggestion[], query: string, limit = 8): ElementSuggestion[] {
  const q = query.trim().toLowerCase();
  if (!q) return list.slice(0, limit);
  const scored = list
    .map((s, i) => {
      const label = s.label.toLowerCase();
      const hint = s.hint?.toLowerCase() ?? "";
      const rank = label.startsWith(q) ? 0 : label.includes(q) ? 1 : hint.includes(q) ? 2 : -1;
      return { s, i, rank };
    })
    .filter((x) => x.rank >= 0 && x.s.label.toLowerCase() !== q);
  scored.sort((a, b) => Number(b.s.near) - Number(a.s.near) || a.rank - b.rank || a.i - b.i);
  return scored.slice(0, limit).map((x) => x.s);
}

// ---------- round groups (SPEC §5) ----------

/** One platform's view of an issue for the round rules (status + last confirmed round of that platform). */
export interface RoundFields {
  status: IssueStatus;
  roundCreated: number;
  lastConfirmedRound: number | null;
}

/** The round view of an issue on platform `p`, or null when it isn't on it. */
export function roundView(issue: Pick<IssueDto, "status" | "roundCreated" | "platforms">, p: Platform): RoundFields | null {
  const e = entryOn(issue, p);
  if (!e) return null;
  return { status: issue.status === "suggested" ? "suggested" : e.status, roundCreated: issue.roundCreated, lastConfirmedRound: e.lastConfirmedRound };
}

/** Open, from an earlier round, and confirmed "Still there" in the current round. */
export function isPersisting(i: RoundFields, round: number): boolean {
  return i.status === "open" && i.roundCreated < round && i.lastConfirmedRound === round;
}

/** Open, from an earlier round, and not yet re-checked in the current round. */
export function isNotRechecked(i: RoundFields, round: number): boolean {
  return i.status === "open" && i.roundCreated < round && (i.lastConfirmedRound === null || i.lastConfirmedRound < round);
}

/** Created in the current round (any status except suggested). */
export function isNewThisRound(i: RoundFields, round: number): boolean {
  return i.status !== "suggested" && i.roundCreated === round;
}
