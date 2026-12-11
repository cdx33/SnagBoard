import type { DesignContext } from "@shared/design-context";
import type { OverlayTransform } from "@shared/expected-specs";
import type { AutoData, IssueSource, IssueStatus, IssueType, Platform, Severity, VariantKind } from "@shared/constants";
import type { IssueDto, ReplyDto } from "@/lib/issues/types";
import type { StatCounts } from "@/lib/stats-types";
import type { FeatureKind, FeatureStatus } from "@shared/features";

/** The data every export is rendered from (SPEC §9). Plain values only, so the renderers are pure. */

export interface ExportShot {
  id: string;
  platform: Platform;
  url: string;
  width: number;
  height: number;
  round: number;
  uploadedBy: string | null;
  createdAt: string;
  /** Overlay alignment (SPEC §6.1 Align); issue cards map build positions through it. */
  overlay?: OverlayTransform | null;
}

/** One project feature (SPEC §8.1) with its checklist per enabled platform. */
export interface ExportFeature extends ExportFeatureRef {
  vendor: string | null;
  statesToCheck: string[];
  platforms: Partial<Record<Platform, { status: FeatureStatus; statesChecked: string[] }>>;
  /** Screen keys where it appears, in project order. */
  screens: string[];
  /** Numbers of linked issues that are open (on any platform). */
  openIssues: number[];
  assignee: string | null;
  notes: string | null;
}

export interface ExportScreen {
  key: string;
  displayName: string;
  stateLabel: string | null;
  categoryKey: string;
  /** 1-based position in the project. */
  step: number;
  figmaNodeId: string;
  figmaLink: string;
  frameW: number;
  frameH: number;
  imageUrl: string;
  imageW: number;
  imageH: number;
  thumbUrl: string;
  annotationsUrl: string | null;
  variantKind: VariantKind | null;
  reviewed: Record<Platform, boolean>;
  /** Current build shot per platform. */
  buildShots: Record<Platform, ExportShot | null>;
  /** Design notes from Figma (SPEC §9; absent or null = none). */
  designContext?: DesignContext | null;
}

export type ExportReply = Pick<ReplyDto, "authorName" | "body" | "createdAt">;

export type ExportFeatureRef = { key: string; name: string; kind: FeatureKind };

export type ExportIssue = Omit<IssueDto, "id" | "version" | "replyCount" | "featureId" | "severityConfirmed" | "progress"> & {
  /** The linked catalogue feature (SPEC §6.2), or null. */
  feature: ExportFeatureRef | null;
  replies: ExportReply[];
  /** The stored Expected as one line ("Gotham Medium 14/14 · #542338 (Cherry Cocoa)"), or null (B17: none attached). */
  expected: string | null;
  /** B17: false while the Expected is auto data (not confirmed by a person) — printed "Expected (unconfirmed)". */
  expectedConfirmed: boolean;
  /** B17: auto data not confirmed yet (null = none). */
  autoData: AutoData | null;
  /** B14: the visual facts as one line ("iOS · colour … ΔE 18.2 ✗ · …"), or null (SPEC §9.4). */
  measured: string | null;
  /** Numbers of the live issues marked as duplicates of this one (SPEC §5), ascending. */
  duplicates: number[];
};

export interface ExportFilter {
  status: IssueStatus[];
  severity: Severity[] | null;
  /** Issue types; `none` = untyped. */
  type: (IssueType | "none")[] | null;
  category: string | null;
  round: number | null;
  source: IssueSource | null;
  hasJira: boolean | null;
  platform: Platform | null;
  assignee: string | null;
  /** Feature keys; `none` = issues without a feature. */
  feature: string[] | null;
  numbers: number[] | null;
}

export interface ExportCounts {
  open: number;
  persisting: number;
  notRechecked: number;
  newThisRound: number;
  resolved: number;
  resolvedThisRound: number;
  wontFix: number;
  suggested: number;
  bySeverity: Record<Severity, number>;
  byPlatform: Partial<Record<Platform, StatCounts>>;
}

export interface ExportDataset {
  exportedAt: Date;
  /** Origin of the request, e.g. `https://snagboard-six.vercel.app` (no trailing slash). */
  appUrl: string;
  filter: ExportFilter;
  project: {
    slug: string;
    name: string;
    status: string;
    currentRound: number;
    /** Enabled platforms, UI order. */
    platforms: Platform[];
    firstPassCompletedAt: string | null;
    figmaUrl: string;
    figmaFileKey: string;
    figmaFileName: string;
    device: { width: number; viewportHeight: number };
    /** B19: the Venn store key for UAT (SPEC §4); absent/null = not set. */
    vennStoreKey?: string | null;
    /** B19: comparison store keys. */
    vennCompareStores?: string[];
  };
  counts: ExportCounts;
  /** In project order; only categories that still have screens. */
  categories: { key: string; name: string }[];
  /** In project order. */
  screens: ExportScreen[];
  /** Ordered: category, screen position, issue number. */
  issues: ExportIssue[];
  /** Project features (kind order, then name); not narrowed by the issue filter. */
  features: ExportFeature[];
  /** B17: screens hidden as duplicates (SPEC §6.3), project order; left out of `screens`, counts and issues. Absent = none. */
  hiddenScreens?: ExportHiddenScreen[];
}

/** A screen hidden as a duplicate of `duplicateOf` (SPEC §6.3). */
export interface ExportHiddenScreen {
  key: string;
  displayName: string;
  stateLabel: string | null;
  duplicateOf: string;
  duplicateOfName: string;
  note: string | null;
  markedAt: string | null;
  markedBy: string | null;
}
