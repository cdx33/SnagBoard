import type { Platform } from "@shared/constants";

/** Project journey (SPEC §8.4): plain JSON in and out, so the server page and the step view's API share it. */

export const STAGE_IDS = ["imported", "features", "screenshots", "review", "triage", "fixing", "recheck", "signoff"] as const;
export type StageId = (typeof STAGE_IDS)[number];

export const STAGE_TITLE: Readonly<Record<StageId, string>> = {
  imported: "Imported",
  features: "Features",
  screenshots: "Screenshots",
  review: "Review",
  triage: "Triage & hand off",
  fixing: "Fixing",
  recheck: "Re-check",
  signoff: "Ready for sign-off",
};

export type StageStatus = "done" | "current" | "todo" | "skipped";

export const STAGE_STATUS_LABEL: Readonly<Record<StageStatus, string>> = {
  done: "Done",
  current: "Now",
  todo: "To do",
  skipped: "Skipped",
};

/** Marks a person sets by hand (SPEC §4 `projects.journey`). */
export const JOURNEY_MARKS = ["features_skipped", "features_done", "handed_off"] as const;
export type JourneyMarkKind = (typeof JOURNEY_MARKS)[number];

export type JourneyDialog = "send" | "export-claude" | "start-round" | "guide" | "finish-first-pass" | "claude-setup";

/** What a button does. `href` = a link; `dialog` = opens one of the existing dialogs; `mark` = POST a journey mark. */
export type JourneyAction =
  | { kind: "href"; label: string; href: string }
  | { kind: "dialog"; label: string; dialog: JourneyDialog; template?: string; preset?: "round" }
  | { kind: "mark"; label: string; mark: JourneyMarkKind; undo?: boolean };

export interface JourneyPlatformInput {
  platform: Platform;
  /** Screens reviewed on this platform. */
  reviewed: number;
  /** First screen (project order) not reviewed here; null when all are. */
  firstUnreviewed: string | null;
  /** Screens that need a screenshot this round: round 1 = every screen; later rounds = screens with issues still open from earlier rounds. */
  required: number;
  /** Of those: with a (current-round, from round 2) build shot. */
  requiredDone: number;
  /** First required screen without one. */
  firstMissing: string | null;
  /** Round ≥ 2: the other screens (optional spot-check for regressions) and how many got a shot this round. */
  spot: number;
  spotDone: number;
  /** Re-check (SPEC §5) on this platform: earlier-round issues carried into this round, and how many are re-checked. */
  recheckTotal: number;
  recheckDone: number;
  /** First screen with issues still to re-check. */
  recheckFirst: string | null;
}

export interface JourneyInput {
  slug: string;
  round: number;
  /** Enabled platforms, UI order. */
  platforms: JourneyPlatformInput[];
  screens: number;
  /** Package import time (ISO). */
  importedAt: string;
  firstPassDone: boolean;
  /** Non-deleted, non-duplicate issues on the enabled platforms. */
  issues: {
    suggested: number;
    open: number;
    openP1P2: number;
    /** Open P1/P2 whose severity no person confirmed (SPEC §4). */
    unconfirmedP1P2: number;
    /** Open issues with no Jira key and never sent with a handoff template, created after the latest "Mark handed off" (this or an earlier round). */
    notHandedOff: number;
  };
  features: {
    /** Detection ran at least once. */
    detected: boolean;
    /** Features in the project. */
    count: number;
    /** Unmapped components at the last detection or list read; null = unknown. */
    unmapped: number | null;
    /** Features not checked on at least one enabled platform. */
    notChecked: number;
  };
  marks: { featuresSkipped: boolean; featuresDone: boolean; handedOff: boolean };
  isTeam: boolean;
  readOnly: boolean;
}

export interface JourneyStage {
  id: StageId;
  title: string;
  status: StageStatus;
  /** One line: why this status. */
  reason: string;
  /** Optional second line (round ≥ 2 spot-check counter). */
  detail?: string;
  /** Features: never the current stage. */
  optional?: boolean;
  /** First = the stage's main action; the rest are secondary links. */
  actions: JourneyAction[];
}

export interface Journey {
  stages: JourneyStage[];
  current: StageId;
  /** 1-based position of `current`. */
  index: number;
  /** Done + skipped stages. */
  done: number;
  /** Ready for sign-off reached. */
  ready: boolean;
  round: number;
}

export interface NextStep {
  /** Rule id (SPEC §8.4); with the round it keys the banner's "dismissed" memory. */
  id: string;
  sentence: string;
  primary: JourneyAction;
  secondary: JourneyAction | null;
}

/** `GET /api/p/<slug>/journey` and the dashboard's server render. */
export interface JourneyPayload {
  journey: Journey;
  next: NextStep;
}

export const journeyKey = (slug: string) => `/api/p/${slug}/journey`;
