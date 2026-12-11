/** Shared product constants (SPEC §2, §4, §5, §6). Imported by the app and the packager. */

export const SEVERITIES = ["P1", "P2", "P3"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const DEFAULT_SEVERITY: Severity = "P2";

export const ISSUE_STATUSES = ["suggested", "open", "resolved", "wont_fix"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const ISSUE_TARGETS = ["design", "build"] as const;
export type IssueTarget = (typeof ISSUE_TARGETS)[number];

export const ISSUE_SHAPES = ["pin", "box"] as const;
export type IssueShape = (typeof ISSUE_SHAPES)[number];

export const ISSUE_SOURCES = ["human", "claude"] as const;
export type IssueSource = (typeof ISSUE_SOURCES)[number];

/** SPEC §1: optional issue type. Order = UI order. */
export const ISSUE_TYPES = ["colour", "font", "spacing", "missing", "copy", "layout", "behaviour"] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];
export const ISSUE_TYPE_LABEL: Readonly<Record<IssueType, string>> = {
  colour: "Colour",
  font: "Font",
  spacing: "Spacing",
  missing: "Missing",
  copy: "Copy",
  layout: "Layout",
  behaviour: "Behaviour",
};

export function isIssueType(v: unknown): v is IssueType {
  return typeof v === "string" && (ISSUE_TYPES as readonly string[]).includes(v);
}

export const PROJECT_STATUSES = ["importing", "ready", "archived"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** SPEC §1: the app builds a project checks. Order = UI order. */
export const PLATFORMS = ["ios", "android"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABEL: Readonly<Record<Platform, string>> = { ios: "iOS", android: "Android" };
export const DEFAULT_PLATFORMS: readonly Platform[] = PLATFORMS;

export function isPlatform(v: unknown): v is Platform {
  return v === "ios" || v === "android";
}

export const VARIANT_KINDS = ["phone", "full"] as const;
export type VariantKind = (typeof VARIANT_KINDS)[number];

export const EVENT_TYPES = [
  "issue_created",
  "issue_edited",
  "issue_moved",
  "status_changed",
  "issue_deleted",
  "issue_restored",
  "reply_added",
  "screen_reviewed",
  "screen_unreviewed",
  "build_shot_added",
  "round_started",
  "first_pass_completed",
  "suggestions_imported",
  "jira_keys_set",
  "issues_sent",
  "changes_applied",
  "journey_marked",
  "project_copied",
  "screen_duplicate_marked",
  "screen_duplicate_cleared",
  /** B19: proposal links written back (Paste from Claude `SNAG-n → proposal <url>`): `{count, urls: {"12": url}}`. */
  "proposals_linked",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** B17: auto data on an issue (SPEC §4 `autoData`): `true` = attached automatically, not confirmed yet. */
export const AUTO_DATA_FIELDS = ["expected", "feature"] as const;
export type AutoDataField = (typeof AUTO_DATA_FIELDS)[number];
export type AutoData = Partial<Record<AutoDataField, true>>;

/** SPEC §5: allowed status transitions. Anything else → 409. (Reject of a suggestion = soft delete, not a status.) */
export const ALLOWED_TRANSITIONS: Readonly<Record<IssueStatus, readonly IssueStatus[]>> = {
  suggested: ["open"],
  open: ["resolved", "wont_fix"],
  resolved: ["open"],
  wont_fix: ["open"],
};

export function canTransition(from: IssueStatus, to: IssueStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/** Jira CSV priority mapping (SPEC §9). */
export const SEVERITY_TO_JIRA_PRIORITY: Readonly<Record<Severity, string>> = {
  P1: "High",
  P2: "Medium",
  P3: "Low",
};

export const LIMITS = {
  displayName: { min: 2, max: 40 },
  assignee: { min: 2, max: 40 },
  /** Max issue numbers in one `numbers=` filter or one send. */
  numbersPerRequest: 1000,
  /** B19: issues in one Fix with Venn proposal download ZIP (card images per issue). */
  vennZipIssues: 50,
  elementName: { min: 2, max: 60 },
  issueBody: { min: 3, max: 2000 },
  replyBody: { min: 1, max: 2000 },
  buildShotMaxBytes: 15 * 1024 * 1024,
  buildShotTypes: ["image/png", "image/jpeg", "image/webp"],
  /** B18 (SPEC §6.1 Stitch): parts per stitched build shot and the stitched image's max height (px). */
  stitchMinParts: 2,
  stitchMaxParts: 6,
  stitchMaxHeight: 20_000,
  aspectWarnRatio: 0.15,
  boxDragThresholdPx: 8,
  moveDragThresholdPx: 4,
  suggestionsPerPaste: 200,
  registerBatchBytes: 2.5 * 1024 * 1024,
  /** Default max JSON body for API writes (413 above it). */
  jsonBodyBytes: 64 * 1024,
  /** Pasted suggestions / project create: larger lists. */
  largeJsonBodyBytes: 1024 * 1024,
  /** SPEC §6.1 colour picker: match when CIEDE2000 ΔE ≤ this. */
  colorMatchDeltaE: 3,
  /** SPEC §6.1 overlay Align: scale range and max offset (× the frame size). */
  overlayScale: { min: 0.25, max: 4 },
  overlayMaxOffsetFrames: 2,
  /** SPEC §6.1 Align "Skip status bar": the build's status bar height in design px (shot fitted to the design width). */
  statusBar: { ios: 54, android: 32 },
  uploadConcurrency: 4,
  uploadRetries: 3,
} as const;

export const SLUG_LENGTH = 12;
/** url-safe, no look-alikes (0/O/o, 1/l/I, etc.). */
export const SLUG_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";

export const TEAM_COOKIE = "snag_team";
export const NAME_COOKIE = "snag_name";
export const NAME_STORAGE_KEY = "snag:name";
export const LAST_SCREEN_STORAGE_PREFIX = "snag:last:";
/** Cookie mirror of `snag:last:<slug>` (path `/p/<slug>`) so the server can open the right screen without a blank first paint. */
export const LAST_SCREEN_COOKIE = "snag_last";
export const PREFS_STORAGE_PREFIX = "snag:prefs:";
export const TEAM_COOKIE_MAX_AGE_S = 30 * 24 * 60 * 60;
export const PASSCODE_HEADER = "x-snag-passcode";

export const UNLOCK_RATE_LIMIT = { maxFailures: 5, windowMs: 10 * 60 * 1000 } as const;

export const UNDO_TOAST_MS = 8000;
export const POLL_INTERVAL_MS = 10_000;
