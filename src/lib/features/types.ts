import type { IssueStatus, Platform, Severity } from "@shared/constants";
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
