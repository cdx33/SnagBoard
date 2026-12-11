import type { AutoData, AutoDataField, IssueStatus, IssueType, Platform, Severity } from "@shared/constants";
import { expectedSuggestion, type IssueElement } from "@shared/element";
import type { ExpectedSpecs } from "@shared/expected-specs";
import {
  addPlatform,
  deriveStateStatus,
  removePlatform,
  setPlatformStatus,
  toPlatformDtos,
  toPlatformState,
  type PlatformState,
} from "./platforms";
import type { IssueDto, IssueGeometry } from "./types";

/** A PATCH as the step view sends it (SPEC §6.2), and the row it should show before the server answers. */
export interface IssueChange {
  elementName?: string;
  body?: string;
  severity?: Severity;
  status?: IssueStatus;
  geometry?: IssueGeometry;
  /** Scope of `status` / `geometry`. */
  platform?: Platform;
  /** With `geometry` on a build issue's other platform: the shot it was dragged on. */
  buildShotId?: string;
  alsoOn?: Platform;
  removeFrom?: Platform;
  assignee?: string | null;
  type?: IssueType | null;
  featureId?: string | null;
  duplicateOf?: number | null;
  /** B19: the Venn proposal link (`null` removes it; team). */
  proposalUrl?: string | null;
  /** B13: a person confirms the severity (sent with every severity change from the UI). */
  severityConfirmed?: true;
  /** B16 retarget. B17: removes an attached Expected unless `expectedSpecs` is sent too. */
  element?: IssueElement | null;
  /** B17: attach (built from the element on the server) or remove (`null`) the Expected. */
  expectedSpecs?: ExpectedSpecs | null;
  /** B17: keep an auto-attached value. */
  confirmAuto?: AutoDataField;
}

function dropAuto(a: AutoData | null, field: AutoDataField): AutoData | null {
  if (!a?.[field]) return a;
  const next = { ...a };
  delete next[field];
  return Object.keys(next).length > 0 ? next : null;
}

/** True when a geometry change on `p` moves the issue's own place there instead of its base position. */
export function movesPlace(issue: Pick<IssueDto, "target" | "buildPlatform">, p: Platform | undefined): boolean {
  return p !== undefined && issue.target === "build" && issue.buildPlatform !== null && issue.buildPlatform !== p;
}

/** The row after `change`, computed the way the server does (it answers with the real row). */
export function applyChange(before: IssueDto, change: IssueChange, by: string, now: string): IssueDto {
  const { geometry, status, platform, buildShotId, alsoOn, removeFrom, severityConfirmed, confirmAuto, expectedSpecs, ...fields } = change;
  let state: PlatformState = toPlatformState(before.platforms);
  const next: IssueDto = { ...before, ...fields };
  const element = change.element !== undefined ? change.element : before.element;
  if (expectedSpecs !== undefined) {
    next.expectedSpecs = expectedSpecs ? (element?.nodeId ? expectedSuggestion(element) : expectedSpecs) : null;
    next.autoData = dropAuto(next.autoData, "expected");
  } else if (change.element !== undefined && before.expectedSpecs) {
    next.expectedSpecs = null;
    next.autoData = dropAuto(next.autoData, "expected");
  }
  if (change.featureId !== undefined) next.autoData = dropAuto(next.autoData, "feature");
  if (confirmAuto) next.autoData = dropAuto(next.autoData, confirmAuto);
  if (alsoOn) state = addPlatform(state, alsoOn);
  if (removeFrom) state = removePlatform(state, removeFrom) ?? state;
  if (status) {
    const r = setPlatformStatus(state, platform ?? null, status, by, now);
    if (r.ok) state = r.state;
  }
  if (geometry) {
    if (movesPlace(before, platform) && platform) {
      const entry = state[platform];
      if (entry && buildShotId) state = { ...state, [platform]: { ...entry, place: { buildShotId, ...geometry } } };
    } else {
      Object.assign(next, geometry);
    }
  }
  next.platforms = toPlatformDtos(state);
  next.status = deriveStateStatus(state);
  if (severityConfirmed) next.severityConfirmed = true;
  else if (change.severity !== undefined) next.severityConfirmed = false;
  const fixed = next.platforms.filter((p) => p.status === "resolved").map((p) => p.platform);
  next.progress = { fixed, verified: before.progress.verified.filter((p) => fixed.includes(p)) };
  return next;
}
