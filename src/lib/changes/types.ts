import type { ChangeField } from "@shared/changes-schema";
import type { Platform } from "@shared/constants";

/** Paste from Claude (SPEC §9): what the preview table shows and what Apply / Undo return. Plain JSON. */

export interface ChangePreviewRow {
  /** Stable within one paste: `<index>:<field>[:<platform>]` or `<index>:new`. Apply takes a list of these. */
  id: string;
  /** 0-based position in the pasted `changes`. */
  index: number;
  issue: number | null;
  field: ChangeField | "new" | "invalid";
  platform: Platform | null;
  /** "Severity", "Status on iOS", "New suggestion", … */
  label: string;
  from: string | null;
  to: string | null;
  /** Why it will be skipped (null = can be applied). */
  warning: string | null;
  /** Changes an existing issue: needs team (SPEC §2). */
  needsTeam: boolean;
  /** For new suggestions: where it goes. */
  where: string | null;
}

export interface ChangesPreview {
  note: string | null;
  rows: ChangePreviewRow[];
}

export interface ChangesApplied {
  batch: string;
  /** Field changes written. */
  applied: number;
  /** Numbers of the issues changed. */
  issues: number[];
  /** Numbers of the new suggestions. */
  created: number[];
  note: string | null;
}

export interface ChangesUndone {
  batch: string;
  reverted: number;
  /** New suggestions of the batch that were rejected again. */
  rejected: number[];
  /** What couldn't be undone (changed since), in words. */
  skipped: string[];
}

export const rowCanApply = (r: ChangePreviewRow, team: boolean) => r.warning === null && (team || !r.needsTeam);
