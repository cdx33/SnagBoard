import type { ProjectStatus, VariantKind } from "@shared/constants";

/** Step view data (B04). Plain JSON (dates as ISO strings) so server render and API polling match. */

export interface StepProject {
  id: string;
  slug: string;
  name: string;
  status: ProjectStatus;
  currentRound: number;
  firstPassCompletedAt: string | null;
  figmaFileKey: string;
}

export interface StepCategory {
  id: string;
  key: string;
  name: string;
}

export interface StepBuildShot {
  id: string;
  url: string;
  width: number;
  height: number;
  round: number;
  uploadedBy: string | null;
  createdAt: string;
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
  reviewedAt: string | null;
  reviewedBy: string | null;
  /** Current (latest non-deleted) build shot. */
  buildShot: StepBuildShot | null;
}

export interface StepData {
  project: StepProject;
  categories: StepCategory[];
  screens: StepScreen[];
}

export function figmaFrameUrl(fileKey: string, figmaNodeId: string): string {
  return `https://www.figma.com/design/${fileKey}/?node-id=${figmaNodeId.replace(":", "-")}`;
}

export function stepPath(slug: string, key: string): string {
  return `/p/${slug}/s/${key}`;
}
