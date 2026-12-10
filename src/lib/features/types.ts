import type { ProgressChip } from "@/lib/issues/progress-chips";
import type { IssueStatus, Platform, Severity } from "@shared/constants";
import type { MatchableSource } from "@shared/design-context";
import type { FeatureKind, FeaturePlatformStates } from "@shared/features";

/** API shapes for the project features checklist (SPEC §8.1). */

export type FrameBox = { x: number; y: number; w: number; h: number };

export interface ProjectFeatureDto {
  /** Catalogue feature id. */
  id: string;
  key: string;
  name: string;
  kind: FeatureKind;
  vendor: string | null;
  statesToCheck: string[];
  /** False when the catalogue entry was deactivated after it was added here. */
  active: boolean;
  platformState: FeaturePlatformStates;
  notes: string | null;
  assignee: string | null;
  version: number;
}

export interface FeatureOccurrenceDto {
  id: string;
  featureId: string;
  screenKey: string;
  box: FrameBox | null;
  source: "auto" | "manual";
  /** The layer/component name (or design note text) that matched. */
  matchedName: string;
  /** Set when the occurrence was found in a design note, not a name (SPEC §8.3). */
  via: MatchableSource | null;
}

/** A linked live, non-suggested issue (for counts, the drawer and the expanded row). */
export interface FeatureIssueDto {
  number: number;
  featureId: string;
  screenKey: string;
  elementName: string;
  severity: Severity;
  status: IssueStatus;
  /** Platforms the issue is open on. */
  openOn: Platform[];
  /** Progress chips (SPEC §6.2). */
  chips: ProgressChip[];
}

/** An active catalogue feature that can be added (picker). */
export interface FeatureOption {
  id: string;
  key: string;
  name: string;
  kind: FeatureKind;
  vendor: string | null;
}

export interface ProjectFeaturesData {
  features: ProjectFeatureDto[];
  occurrences: FeatureOccurrenceDto[];
  issues: FeatureIssueDto[];
  /** Active catalogue features (for "Add feature" / the issue form picker). */
  options: FeatureOption[];
  detection: { at: string; screens: number; screensWithComponents: number } | null;
}

/** What the features UI needs about a screen (names, thumbnails, frame size for box hints). */
export interface FeatureScreenInfo {
  key: string;
  displayName: string;
  thumbUrl: string;
  thumbW: number;
  thumbH: number;
  frameW: number;
  frameH: number;
  /** Full design image (Lightbox). */
  imageUrl: string;
  imageW: number;
  imageH: number;
  stateLabel: string | null;
  /** Short label notes from the design (state hints, SPEC §8.1). */
  labels: string[];
  /** Current build shot per platform (Lightbox design vs build). */
  buildShots: Partial<Record<Platform, { url: string; width: number; height: number } | null>>;
}

/** Linked issues open on `platform` (any platform when null). */
export function openIssuesOf(issues: readonly FeatureIssueDto[], featureId: string, platform: Platform | null): FeatureIssueDto[] {
  return issues.filter((i) => i.featureId === featureId && i.status === "open" && (platform === null || i.openOn.includes(platform)));
}

/** Screen keys a feature appears on, in occurrence (project) order. */
export function featureScreens(occurrences: readonly FeatureOccurrenceDto[], featureId: string): string[] {
  const out: string[] = [];
  for (const o of occurrences) if (o.featureId === featureId && !out.includes(o.screenKey)) out.push(o.screenKey);
  return out;
}

export const featureStepHref = (slug: string, screenKey: string, featureKey: string) => `/p/${slug}/s/${screenKey}?feature=${featureKey}`;

/** A component name ignored by detection, team-wide (SPEC §8.3). */
export type IgnoredName = { name: string; displayName: string; createdBy: string | null; createdAt: string };
