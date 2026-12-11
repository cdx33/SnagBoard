import type { VisualFacts } from "@shared/visual-facts";
import type { AutoData, IssueShape, IssueSource, IssueStatus, IssueTarget, IssueType, Platform, Severity } from "@shared/constants";
import type { IssueElement } from "@shared/element";
import type { ExpectedSpecs } from "@shared/expected-specs";
import type { IssuePlatformDto } from "./platforms";

/** Issue as the API and the step view see it (SPEC §4). Plain JSON: dates are ISO strings. */
export interface IssueDto {
  id: string;
  number: number;
  screenKey: string;
  target: IssueTarget;
  /** The build shot it was created on (target = build). Null if that shot is gone. */
  buildShotId: string | null;
  /** Platform of that build shot (null for design issues or a gone shot). */
  buildPlatform: Platform | null;
  shape: IssueShape;
  /** 0..1 relative to the target image; `w`/`h` null for pins. */
  x: number;
  y: number;
  w: number | null;
  h: number | null;
  elementName: string;
  body: string;
  severity: Severity;
  /** Overall status (SPEC §5): derived from `platforms`. */
  status: IssueStatus;
  /** One entry per platform the issue is on, in UI order (SPEC §4 `platformState`). */
  platforms: IssuePlatformDto[];
  source: IssueSource;
  roundCreated: number;
  jiraKey: string | null;
  /** B19: the Venn proposal's review URL (SPEC §4); null = none. */
  proposalUrl: string | null;
  assignee: string | null;
  type: IssueType | null;
  /** The annotated element the issue was created over (SPEC §6.2 "Expected"); null when none. */
  expectedSpecs: ExpectedSpecs | null;
  /** B16: the design node the issue is about, with its spec from Figma (SPEC §4); null = name only. */
  element: IssueElement | null;
  /** B14: measured on the build shot (SPEC §9.4); null = design-side or not measured yet. */
  visualFacts: VisualFacts | null;
  /** Catalogue feature the issue belongs to (SPEC §6.2); null when none. */
  featureId: string | null;
  /** B17: values attached automatically before B17, not confirmed by a person yet (SPEC §4 `autoData`). */
  autoData: AutoData | null;
  /** Number of the original when this issue is a duplicate (SPEC §5); null otherwise. */
  duplicateOf: number | null;
  /** Numbers of live issues marked as duplicates of this one (SPEC §5), ascending. */
  duplicates: number[];
  lastSentAt: string | null;
  lastSentTo: string | null;
  /** B13: a person confirmed the severity (SPEC §4). */
  severityConfirmed: boolean;
  /** B13: compact progress for list chips (SPEC §6.2), derived from the issue row. */
  progress: IssueProgress;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  replyCount: number;
}

/** B13 compact progress (SPEC §6.2): platforms where the issue is fixed, and where the fix was verified in a later round. */
export interface IssueProgress {
  fixed: Platform[];
  /** Resolved in a later round than the issue was found (a re-check "Fixed" or a later-round resolve). */
  verified: Platform[];
}

export interface ReplyDto {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface IssueWithReplies {
  issue: IssueDto;
  replies: ReplyDto[];
}

/** 0..1 geometry of a pin (w/h null) or box. */
export interface IssueGeometry {
  x: number;
  y: number;
  w: number | null;
  h: number | null;
}

export function issuePath(slug: string, number: number): string {
  return `/api/p/${slug}/issues/${number}`;
}

export function issueLink(slug: string, screenKey: string, number: number, platform?: Platform | null): string {
  return `/p/${slug}/s/${screenKey}?issue=${number}${platform ? `&platform=${platform}` : ""}`;
}
