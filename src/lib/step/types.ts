import type { OverlayTransform } from "@shared/expected-specs";
import type { BuildShotStitch } from "@/lib/stitch/types";
import type { Platform, ProjectStatus, VariantKind } from "@shared/constants";

/** Step view data (B04). Plain JSON (dates as ISO strings) so server render and API polling match. */

export interface StepProject {
  id: string;
  slug: string;
  name: string;
  status: ProjectStatus;
  currentRound: number;
  firstPassCompletedAt: string | null;
  figmaFileKey: string;
  /** Platforms this project checks (≥ 1, UI order). */
  platforms: Platform[];
  /** Device viewport height (design px): "Fit screen" fits this much of a long screen. */
  viewportHeight: number;
}

export interface StepCategory {
  id: string;
  key: string;
  name: string;
}

export interface StepBuildShot {
  id: string;
  platform: Platform;
  url: string;
  width: number;
  height: number;
  round: number;
  uploadedBy: string | null;
  createdAt: string;
  /** Overlay alignment (SPEC §6.1 Align); null = not aligned. */
  overlay: OverlayTransform | null;
  /** B18: parts and seams when stitched from several screenshots (SPEC §6.1 Stitch); null = one screenshot. */
  stitch: BuildShotStitch | null;
}

/** "Light" screen: everything the step needs except annotation content. */
export interface StepScreen {
  id: string;
  key: string;
  categoryId: string;
  figmaNodeId: string;
  displayName: string;
  stateLabel: string | null;
  position: number;
  frameW: number;
  frameH: number;
  imageUrl: string;
  imageW: number;
  imageH: number;
  thumbUrl: string;
  thumbW: number;
  thumbH: number;
  annotationsUrl: string | null;
  variantKind: VariantKind | null;
  /** Number of design notes (SPEC §6.1 Notes tab, §7 map mark). */
  notes: number;
  /** Reviewed per platform (SPEC §6.1). */
  reviewed: Record<Platform, StepReview | null>;
  /** Current (latest non-deleted) build shot per platform. */
  buildShots: Record<Platform, StepBuildShot | null>;
  /** B17 (SPEC §6.3): set on a hidden duplicate screen (only reachable by its URL); absent/null = visible. */
  duplicate?: StepDuplicate | null;
}

export interface StepDuplicate {
  /** The original's key and name. */
  of: string;
  ofName: string;
  note: string | null;
  markedAt: string | null;
  markedBy: string | null;
}

export interface StepReview {
  at: string;
  by: string | null;
}

/** Reviewed on every one of `platforms`. */
export function isFullyReviewed(screen: Pick<StepScreen, "reviewed">, platforms: readonly Platform[]): boolean {
  return platforms.every((p) => screen.reviewed[p] !== null);
}

export interface StepData {
  project: StepProject;
  categories: StepCategory[];
  screens: StepScreen[];
  /** B17: hidden duplicate screens (not in navigation; their URL shows a banner). */
  hidden: StepScreen[];
  /** Assignee names used in the project (suggestions in the thread). */
  assignees: string[];
}

export function figmaFrameUrl(fileKey: string, figmaNodeId: string): string {
  return `https://www.figma.com/design/${fileKey}/?node-id=${figmaNodeId.replace(":", "-")}`;
}

export function stepPath(slug: string, key: string, platform?: Platform | null): string {
  return `/p/${slug}/s/${key}${platform ? `?platform=${platform}` : ""}`;
}
