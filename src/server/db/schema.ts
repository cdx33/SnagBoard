import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import {
  EVENT_TYPES,
  type AutoData,
  ISSUE_SHAPES,
  ISSUE_SOURCES,
  ISSUE_STATUSES,
  ISSUE_TARGETS,
  ISSUE_TYPES,
  PLATFORMS,
  PROJECT_STATUSES,
  SEVERITIES,
  VARIANT_KINDS,
} from "@shared/constants";
import type { ImportPlan } from "@/lib/import/schemas";
import type { PlatformState } from "@/lib/issues/platforms";
import type { ExpectedSpecs, OverlayTransform } from "@shared/expected-specs";
import type { BuildShotStitch } from "@/lib/stitch/types";
import type { IssueElement } from "@shared/element";
import { FEATURE_KINDS, FEATURE_SOURCES, type FeaturePlatformStates } from "@shared/features";
import type { VisualFacts } from "@shared/visual-facts";
import type { BaselineInfo, SetupSteps } from "@shared/claude-setup";
import type { DesignContext, MatchableSource } from "@shared/design-context";

/** Data model — SPEC §4. Column names are snake_case in Postgres (drizzle `casing`). */

export const projectStatusEnum = pgEnum("project_status", PROJECT_STATUSES);
export const variantKindEnum = pgEnum("variant_kind", VARIANT_KINDS);
export const issueTargetEnum = pgEnum("issue_target", ISSUE_TARGETS);
export const issueShapeEnum = pgEnum("issue_shape", ISSUE_SHAPES);
export const severityEnum = pgEnum("severity", SEVERITIES);
export const issueStatusEnum = pgEnum("issue_status", ISSUE_STATUSES);
export const issueSourceEnum = pgEnum("issue_source", ISSUE_SOURCES);
export const eventTypeEnum = pgEnum("event_type", EVENT_TYPES);
export const platformEnum = pgEnum("platform", PLATFORMS);
export const issueTypeEnum = pgEnum("issue_type", ISSUE_TYPES);
export const featureKindEnum = pgEnum("feature_kind", FEATURE_KINDS);
export const featureSourceEnum = pgEnum("feature_source", FEATURE_SOURCES);

const id = () => text().primaryKey().default(sql`gen_random_uuid()::text`);
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const version = () => integer().notNull().default(1);
const deletedAt = () => timestamp({ withTimezone: true });

export type Device = { width: number; viewportHeight: number };
/** SPEC §4 `projects.featureDetection`: the last detection run (B11). */
export type FeatureDetection = {
  at: string;
  screens: number;
  screensWithComponents: number;
  /** B16: screens whose annotations carry the element tree; absent = detected before B16 (treated as 0). */
  screensWithTree?: number;
  /** B13: unmapped component count at the last detection or unmapped-list read; absent = unknown. */
  unmapped?: number;
};
/** B13 `projects.journey` (SPEC §4): the few journey stages a person marks by hand. */
export type JourneyMark = { by: string; at: string };
export type JourneyMarks = {
  featuresSkipped?: JourneyMark;
  featuresDone?: JourneyMark;
  /** Per round number. */
  handedOff?: Record<string, JourneyMark>;
};
/** B15.2 `projects.copiedFrom` (SPEC §4, §10.1): where a duplicate came from; `progress` is present while its files are still being copied. */
export type CopiedFrom = {
  projectId: string;
  name: string;
  slug: string;
  /** The original's package id, put back on the copy once it is ready (while copying it is `copy:<id>` so it can't clash with an import). */
  packageId: string;
  at: string;
  options: { issues: boolean; buildShots: boolean; progress: boolean };
  progress?: { copied: number; total: number; missing: number };
};
export type FrameBox = { x: number; y: number; w: number; h: number };

export const projects = pgTable(
  "projects",
  {
    id: id(),
    slug: text().notNull(),
    name: text().notNull(),
    figmaFileKey: text().notNull(),
    figmaFileName: text().notNull(),
    figmaRootNodeId: text().notNull(),
    figmaUrl: text().notNull(),
    packageVersion: integer().notNull(),
    /** Not in SPEC §4 by name, but needed for resumable import (SPEC §10: "checked by packageId"). */
    packageId: text().notNull(),
    /** Not in SPEC §4: the resolved import choices while `status = importing` (resume + finish check). Cleared on finish. */
    importPlan: jsonb().$type<ImportPlan>(),
    device: jsonb().$type<Device>().notNull(),
    status: projectStatusEnum().notNull().default("importing"),
    currentRound: integer().notNull().default(1),
    /** SPEC §4/§5: platforms this project checks (≥ 1). B09. */
    platforms: platformEnum()
      .array()
      .notNull()
      .default(sql`'{ios,android}'::platform[]`),
    /** Not in SPEC §4: last issue number handed out. Bumped in the same statement that inserts an issue (B05). */
    lastIssueNumber: integer().notNull().default(0),
    firstPassCompletedAt: timestamp({ withTimezone: true }),
    /** When the last Export for Claude ZIP started (SPEC §9.2); "Changes since last Claude export" reads it. */
    lastClaudeExportAt: timestamp({ withTimezone: true }),
    /** B11: last feature detection run (SPEC §4); null = never ran. */
    featureDetection: jsonb().$type<FeatureDetection>(),
    /** B13: hand-marked journey stages (SPEC §4, §8.4); null = none. */
    journey: jsonb().$type<JourneyMarks>(),
    /** B15.2: set on a duplicate (SPEC §10.1); null = not a copy. */
    copiedFrom: jsonb().$type<CopiedFrom>(),
    /** B19: the Venn store key for UAT (SPEC §4), e.g. `sculpted-uat`; null = not set. */
    vennStoreKey: text(),
    /** B19: store keys to compare with in Fix with Venn proposal tasks (≤ 10). */
    vennCompareStores: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex("projects_slug_uq").on(t.slug),
    // At most one unfinished import per package, so a second POST resumes instead of duplicating.
    uniqueIndex("projects_importing_package_uq").on(t.packageId).where(sql`${t.status} = 'importing'`),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: id(),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    key: text().notNull(),
    name: text().notNull(),
    position: integer().notNull(),
  },
  (t) => [uniqueIndex("categories_project_key_uq").on(t.projectId, t.key)],
);

export const screens = pgTable(
  "screens",
  {
    id: id(),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    categoryId: text()
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    key: text().notNull(),
    figmaNodeId: text().notNull(),
    figmaName: text().notNull(),
    displayName: text().notNull(),
    stateLabel: text(),
    position: integer().notNull(),
    frameW: doublePrecision().notNull(),
    frameH: doublePrecision().notNull(),
    imageUrl: text().notNull(),
    imageW: integer().notNull(),
    imageH: integer().notNull(),
    imageScale: doublePrecision().notNull(),
    thumbUrl: text().notNull(),
    thumbW: integer().notNull(),
    thumbH: integer().notNull(),
    annotationsUrl: text(),
    /** Design notes (B15): copy of the annotations' `designContext`; null = the package had none. */
    designContext: jsonb().$type<DesignContext>(),
    variantGroupKey: text(),
    variantKind: variantKindEnum(),
    /** @deprecated B09: replaced by `reviewedIosAt`/`reviewedAndroidAt` (backfilled). Not read or written; dropped later. */
    reviewedAt: timestamp({ withTimezone: true }),
    /** @deprecated B09: see `reviewedAt`. */
    reviewedBy: text(),
    reviewedIosAt: timestamp({ withTimezone: true }),
    reviewedIosBy: text(),
    reviewedAndroidAt: timestamp({ withTimezone: true }),
    reviewedAndroidBy: text(),
    /** B17: key of the original screen when this one is a hidden duplicate (SPEC §6.3); null = visible. */
    duplicateOf: text(),
    duplicateNote: text(),
    duplicateMarkedAt: timestamp({ withTimezone: true }),
    duplicateMarkedBy: text(),
    /** B17: 16-hex dHash of the top viewport from the package manifest; null for older imports. */
    imageHash: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex("screens_project_key_uq").on(t.projectId, t.key),
    index("screens_project_position_idx").on(t.projectId, t.position),
  ],
);

export const buildShots = pgTable(
  "build_shots",
  {
    id: id(),
    screenId: text()
      .notNull()
      .references(() => screens.id, { onDelete: "cascade" }),
    /** Default only so that rows written by a pre-B09 deployment during the migration window land on iOS. */
    platform: platformEnum().notNull().default("ios"),
    round: integer().notNull(),
    url: text().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    uploadedBy: text(),
    /** Overlay alignment (SPEC §6.1 Align): offset in design px + scale; null = not aligned. */
    overlay: jsonb().$type<OverlayTransform>(),
    overlayUpdatedAt: timestamp({ withTimezone: true }),
    /** B18 (SPEC §6.1 Stitch): parts and seams of a stitched shot; null = a single screenshot. */
    stitch: jsonb().$type<BuildShotStitch>(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index("build_shots_screen_idx").on(t.screenId, t.createdAt),
    index("build_shots_screen_platform_idx").on(t.screenId, t.platform, t.createdAt),
  ],
);

export const issues = pgTable(
  "issues",
  {
    id: id(),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    screenId: text()
      .notNull()
      .references(() => screens.id, { onDelete: "cascade" }),
    number: integer().notNull(),
    target: issueTargetEnum().notNull(),
    buildShotId: text().references(() => buildShots.id, { onDelete: "set null" }),
    shape: issueShapeEnum().notNull(),
    x: doublePrecision().notNull(),
    y: doublePrecision().notNull(),
    w: doublePrecision(),
    h: doublePrecision(),
    elementName: text().notNull(),
    body: text().notNull(),
    severity: severityEnum().notNull().default("P2"),
    /** Overall status, derived from `platformState` (SPEC §5). */
    status: issueStatusEnum().notNull(),
    /** Per-platform status, resolve, re-check and place (SPEC §4). One key per platform the issue is on. */
    platformState: jsonb().$type<PlatformState>().notNull(),
    source: issueSourceEnum().notNull().default("human"),
    roundCreated: integer().notNull(),
    /** @deprecated B09: moved into `platformState.<p>.lastConfirmedRound`. Not read or written; dropped later. */
    lastConfirmedRound: integer(),
    jiraKey: text(),
    /** B19: review URL of the Venn proposal made for this issue (SPEC §4); written back with Paste from Claude. */
    proposalUrl: text(),
    assignee: text(),
    /** Optional issue type (SPEC §1). */
    type: issueTypeEnum(),
    /** The annotated element the issue was created over (SPEC §4), frame px. */
    expectedSpecs: jsonb().$type<ExpectedSpecs>(),
    /** B16: the design node the issue is about (SPEC §4 `element`), with its spec from Figma; null = name only. */
    element: jsonb().$type<IssueElement>(),
    /** B17: fields attached automatically before B17 and not confirmed by a person yet (SPEC §4 `autoData`). */
    autoData: jsonb().$type<AutoData>(),
    lastSentAt: timestamp({ withTimezone: true }),
    lastSentTo: text(),
    /** B11: the feature this issue is about (SPEC §6.2). */
    featureId: text().references(() => featureCatalogue.id, { onDelete: "set null" }),
    /** Number of the original issue in the same project when this one is a duplicate (SPEC §5). */
    duplicateOf: integer(),
    /** B13: a person confirmed the severity (SPEC §4); null = not confirmed (Claude set it). */
    severityConfirmedAt: timestamp({ withTimezone: true }),
    severityConfirmedBy: text(),
    /** B14: measured on the build shot (SPEC §9.4); null = design-side or not measured yet. Never bumps `version`. */
    visualFacts: jsonb().$type<VisualFacts>(),
    authorName: text().notNull(),
    /** @deprecated B09: moved into `platformState`. Not read or written; dropped later. */
    resolvedAt: timestamp({ withTimezone: true }),
    /** @deprecated B09: see `resolvedAt`. */
    resolvedBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
    deletedAt: deletedAt(),
  },
  (t) => [
    uniqueIndex("issues_project_number_uq").on(t.projectId, t.number),
    index("issues_project_status_idx").on(t.projectId, t.status),
    index("issues_screen_idx").on(t.screenId),
    index("issues_feature_idx").on(t.featureId),
    index("issues_project_duplicate_idx").on(t.projectId, t.duplicateOf),
  ],
);

export const replies = pgTable(
  "replies",
  {
    id: id(),
    issueId: text()
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    authorName: text().notNull(),
    body: text().notNull(),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("replies_issue_idx").on(t.issueId)],
);

export const events = pgTable(
  "events",
  {
    id: id(),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    issueId: text().references(() => issues.id, { onDelete: "cascade" }),
    screenId: text().references(() => screens.id, { onDelete: "cascade" }),
    type: eventTypeEnum().notNull(),
    by: text(),
    data: jsonb().$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index("events_project_created_idx").on(t.projectId, t.createdAt)],
);

export const authAttempts = pgTable(
  "auth_attempts",
  {
    id: id(),
    ip: text().notNull(),
    ok: boolean().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("auth_attempts_ip_created_idx").on(t.ip, t.createdAt)],
);

export type Project = typeof projects.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type Screen = typeof screens.$inferSelect;
export type BuildShot = typeof buildShots.$inferSelect;
export type Issue = typeof issues.$inferSelect;
export type Reply = typeof replies.$inferSelect;
export type Event = typeof events.$inferSelect;

/**
 * Packages waiting to import (SPEC §10 "inbox"). The packager uploads the zip to storage
 * (`inbox/<packageId>/<fileName>`) and registers it here through `POST /api/inbox`.
 */
export const inboxPackages = pgTable(
  "inbox_packages",
  {
    packageId: text().primaryKey(),
    name: text().notNull(),
    fileName: text().notNull(),
    /** When the package was built (manifest `createdAt`); the list is newest first. */
    createdAt: timestamp({ withTimezone: true }).notNull(),
    screens: integer().notNull(),
    size: integer().notNull(),
    figmaUrl: text().notNull(),
    url: text().notNull(),
    publishedAt: createdAt(),
  },
  (t) => [index("inbox_packages_created_idx").on(t.createdAt)],
);

// ---------- B11: features, integrations & states checklist (SPEC §4, §8.1–§8.3) ----------

/** Team-wide catalogue. Never deleted (deactivate). */
export const featureCatalogue = pgTable(
  "feature_catalogue",
  {
    id: id(),
    /** Kebab of the name at creation; never changes (Jira label `feature-<key>`, URLs). */
    key: text().notNull(),
    name: text().notNull(),
    kind: featureKindEnum().notNull().default("feature"),
    vendor: text(),
    matchRules: jsonb().$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    statesToCheck: jsonb().$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    notes: text(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [uniqueIndex("feature_catalogue_key_uq").on(t.key), uniqueIndex("feature_catalogue_name_uq").on(sql`lower(${t.name})`)],
);

/** Unmapped component names the team chose to ignore (normalised, SPEC §8.3). */
export const featureIgnoredNames = pgTable("feature_ignored_names", {
  name: text().primaryKey(),
  displayName: text().notNull(),
  createdBy: text(),
  createdAt: createdAt(),
});

/** A feature in a project: per-platform status + state ticks, notes, assignee. */
export const projectFeatures = pgTable(
  "project_features",
  {
    id: id(),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    featureId: text()
      .notNull()
      .references(() => featureCatalogue.id),
    platformState: jsonb().$type<FeaturePlatformStates>().notNull().default(sql`'{}'::jsonb`),
    notes: text(),
    assignee: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [uniqueIndex("project_features_project_feature_uq").on(t.projectId, t.featureId)],
);

/** Where a feature appears: a screen + box (frame px) or the whole screen (box null). */
export const featureOccurrences = pgTable(
  "feature_occurrences",
  {
    id: id(),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    featureId: text()
      .notNull()
      .references(() => featureCatalogue.id),
    screenId: text()
      .notNull()
      .references(() => screens.id, { onDelete: "cascade" }),
    box: jsonb().$type<FrameBox>(),
    source: featureSourceEnum().notNull(),
    matchedName: text().notNull(),
    /** B15: the design-note source an `auto` occurrence was found in; null = a name. */
    matchedVia: text().$type<MatchableSource>(),
    createdAt: createdAt(),
  },
  (t) => [index("feature_occurrences_project_idx").on(t.projectId), index("feature_occurrences_screen_idx").on(t.screenId)],
);

export type CatalogueRow = typeof featureCatalogue.$inferSelect;
export type ProjectFeatureRow = typeof projectFeatures.$inferSelect;
export type FeatureOccurrenceRow = typeof featureOccurrences.$inferSelect;

// ---------- B14: Claude hub + setup (SPEC §4, §8.7, §9.3) ----------

/** The wizard's step ids (SPEC §8.7), in order. */
export type ClaudeSetup = { steps: SetupSteps };
export type ClaudeBaseline = BaselineInfo;

/** One row per project, created on first use. The key is the hub's access key; it is not the slug. */
export const claudeHubs = pgTable(
  "claude_hubs",
  {
    projectId: text()
      .primaryKey()
      .references(() => projects.id, { onDelete: "cascade" }),
    key: text(),
    enabled: boolean().notNull().default(false),
    keyCreatedAt: timestamp({ withTimezone: true }),
    lastUsedAt: timestamp({ withTimezone: true }),
    setup: jsonb().$type<ClaudeSetup>().notNull().default(sql`'{"steps":{}}'::jsonb`),
    baseline: jsonb().$type<ClaudeBaseline>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("claude_hubs_key_uq").on(t.key)],
);
export type ClaudeHubRow = typeof claudeHubs.$inferSelect;

/** Fixed-window request counters (per minute), e.g. `hub:<key>`. */
export const rateLimits = pgTable(
  "rate_limits",
  {
    bucket: text().notNull(),
    windowStart: timestamp({ withTimezone: true }).notNull(),
    count: integer().notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.bucket, t.windowStart] })],
);
