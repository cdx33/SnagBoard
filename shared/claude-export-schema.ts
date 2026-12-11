import { z } from "zod";
import { EVENT_TYPES, ISSUE_TYPES, PLATFORMS } from "./constants";
import { exportFeatureSchema, exportIssueSchema, exportScreenSchema, exportSchema } from "./export-schema";
import { designContextSchema } from "./design-context";
import { FEATURE_STATUSES } from "./features";

/**
 * `data.json` of an Export for Claude ZIP and `GET /api/p/[slug]/claude.json` — format `snag-claude-export@1`
 * (SPEC §9.2, PACKAGE-FORMAT §5). Issues, screens and features are the `snag-export@9` shapes plus a few fields.
 */
export const CLAUDE_EXPORT_FORMAT = "snag-claude-export@1";

const n = z.number().int().nonnegative();
const platform = z.enum(PLATFORMS);
const iso = z.iso.datetime();

const statCounts = z.object({
  open: n,
  persisting: n,
  notRechecked: n,
  newThisRound: n,
  resolved: n,
  resolvedThisRound: n,
  wontFix: n,
  suggested: n,
});
const bySeverity = z.object({ P1: n, P2: n, P3: n });

/** The overview's numbers: `ProjectStats` of src/server/stats.ts (the dashboard's numbers) + feature coverage. */
export const claudeStatsSchema = z.object({
  round: z.number().int().positive(),
  platforms: z.array(platform),
  screens: z.object({ total: n, reviewed: z.partialRecord(platform, n), complete: n }),
  counts: statCounts,
  byPlatform: z.partialRecord(platform, statCounts),
  bySeverity,
  byType: z.record(z.enum([...ISSUE_TYPES, "none"]), n),
  byCategory: z.array(z.object({ key: z.string(), name: z.string(), open: n, resolved: n, total: n })),
  topScreens: z.array(z.object({ key: z.string(), displayName: z.string(), stateLabel: z.string().nullable(), open: n })),
  duplicates: n,
  openByPlatformSeverity: z.partialRecord(platform, bySeverity),
  byAssignee: z.array(z.object({ name: z.string().nullable(), open: n })),
  byFeature: z.array(z.object({ feature: z.string().nullable(), name: z.string().nullable(), open: n })),
  perRound: z.array(z.object({ round: z.number().int().positive(), opened: n, resolved: n, persisting: n })),
  featureCoverage: z.object({
    total: n,
    platforms: z.partialRecord(platform, z.object({ checked: n, total: n, byStatus: z.record(z.enum(FEATURE_STATUSES), n) })),
  }),
});

export const claudeFileSchema = z.object({
  path: z.string(),
  kind: z.enum(["text", "card", "screen"]),
  issue: z.number().int().positive().optional(),
  screen: z.string().optional(),
  platform: platform.optional(),
});

export const claudeIssueSchema = exportIssueSchema.extend({
  screenName: z.string(),
  category: z.string().nullable(),
  /** The card: a file in the ZIP, an absolute URL (live link), or null (compact P3 / cards off). */
  card: z.string().nullable(),
  cardUrl: z.string(),
  replyCount: n,
});

export const claudeScreenSchema = exportScreenSchema.omit({ compareUrls: true }).extend({
  category: z.string().nullable(),
  /** Full-screen image files in the ZIP (only with "Include full screens"). */
  files: z.array(z.string()),
  /** Design notes from Figma (B15, additive): the screen's own notes; null when the screen has none. */
  designContext: designContextSchema.nullable(),
  /** Ids of the shared component notes this screen uses (`sharedComponentNotes`). */
  sharedNotes: z.array(z.string()),
});

/** A component description identical on 2+ screens, listed once (B15). */
export const claudeSharedNoteSchema = z.object({
  id: z.string(),
  componentName: z.string().nullable(),
  text: z.string(),
  nodeId: z.string().nullable(),
  screens: z.array(z.string()),
});

export const claudeActivitySchema = z.object({
  at: iso,
  by: z.string().nullable(),
  type: z.enum(EVENT_TYPES),
  issue: z.number().int().positive().nullable(),
  screen: z.string().nullable(),
  platform: platform.nullable(),
  /** The activity.md line without time and person. */
  text: z.string(),
  source: z.enum(["human", "claude"]),
  note: z.string().nullable(),
});

export const claudeExportSchema = z.object({
  format: z.literal(CLAUDE_EXPORT_FORMAT),
  asOf: iso,
  project: z.object({
    slug: z.string(),
    name: z.string(),
    url: z.string(),
    figmaUrl: z.string(),
    round: z.number().int().positive(),
    platforms: z.array(platform),
    firstPassCompletedAt: iso.nullable(),
    lastClaudeExportAt: iso.nullable(),
  }),
  scope: z.object({
    /** The issue filter (snag-export@9 `filter`). */
    filter: exportSchema.shape.filter,
    filterText: z.string(),
    mode: z.enum(["full", "compact", "since_last", "since", "live", "hub"]),
    /** File layout of the ZIP: `flat` = every file at the root (Project baseline). Absent in older files. */
    layout: z.enum(["folders", "flat"]).optional(),
    /** Start of "changes since" (ISO) and its words. */
    since: z.object({ at: iso, label: z.string() }).nullable(),
    cards: z.boolean(),
    screens: z.boolean(),
    note: z.string().nullable(),
  }),
  stats: claudeStatsSchema,
  categories: z.array(z.object({ key: z.string(), name: z.string() })),
  screens: z.array(claudeScreenSchema),
  issues: z.array(claudeIssueSchema),
  features: z.array(exportFeatureSchema),
  activity: z.array(claudeActivitySchema),
  activitySince: iso.nullable(),
  files: z.array(claudeFileSchema),
  /** Shared component notes used by the listed screens (B15, additive). */
  sharedComponentNotes: z.array(claudeSharedNoteSchema),
});

export type ClaudeExport = z.infer<typeof claudeExportSchema>;
