import { z } from "zod";
import { ISSUE_SHAPES, ISSUE_SOURCES, ISSUE_STATUSES, ISSUE_TARGETS, SEVERITIES, VARIANT_KINDS } from "./constants";

/** Machine-readable export — `snag-export@1` (SPEC §9). Served by `GET /api/p/[slug]/export.json`. */
export const EXPORT_FORMAT = "snag-export@1";

const isoOrNull = z.iso.datetime().nullable();

export const exportBuildShotSchema = z.object({
  url: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  round: z.number().int().positive(),
  uploadedBy: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

export const exportScreenSchema = z.object({
  key: z.string(),
  displayName: z.string(),
  stateLabel: z.string().nullable(),
  categoryKey: z.string(),
  /** 1-based position in the project (the "Step 41" of the UI). */
  step: z.number().int().positive(),
  figmaNodeId: z.string(),
  figmaLink: z.string(),
  stepUrl: z.string(),
  imageUrl: z.string(),
  imageW: z.number().int().positive(),
  imageH: z.number().int().positive(),
  thumbUrl: z.string(),
  annotationsUrl: z.string().nullable(),
  variantKind: z.enum(VARIANT_KINDS).nullable(),
  reviewed: z.boolean(),
  /** The current (latest) build shot, or null. */
  buildShot: exportBuildShotSchema.nullable(),
  /** Side-by-side design/build tiles (`compare.png?tile=N`), one URL per tile. */
  compareUrls: z.array(z.string()),
});

export const exportReplySchema = z.object({
  authorName: z.string(),
  body: z.string(),
  createdAt: z.iso.datetime(),
});

export const exportIssueSchema = z.object({
  number: z.number().int().positive(),
  snagId: z.string().regex(/^SNAG-\d+$/),
  screenKey: z.string(),
  target: z.enum(ISSUE_TARGETS),
  shape: z.enum(ISSUE_SHAPES),
  /** 0..1 relative to the target image (design or build shot); `w`/`h` are null for pins. */
  x: z.number(),
  y: z.number(),
  w: z.number().nullable(),
  h: z.number().nullable(),
  buildShotUrl: z.string().nullable(),
  severity: z.enum(SEVERITIES),
  status: z.enum(ISSUE_STATUSES),
  source: z.enum(ISSUE_SOURCES),
  elementName: z.string(),
  body: z.string(),
  /** Intended font and colour of the text layer under the pin/box, when there is one. */
  expected: z.string().nullable(),
  roundCreated: z.number().int().positive(),
  lastConfirmedRound: z.number().int().positive().nullable(),
  jiraKey: z.string().nullable(),
  authorName: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  resolvedAt: isoOrNull,
  resolvedBy: z.string().nullable(),
  links: z.object({ snag: z.string(), crop: z.string(), figma: z.string() }),
  replies: z.array(exportReplySchema),
});

const counts = z.object({
  open: z.number().int().nonnegative(),
  persisting: z.number().int().nonnegative(),
  notRechecked: z.number().int().nonnegative(),
  newThisRound: z.number().int().nonnegative(),
  resolved: z.number().int().nonnegative(),
  resolvedThisRound: z.number().int().nonnegative(),
  wontFix: z.number().int().nonnegative(),
  suggested: z.number().int().nonnegative(),
  /** Open issues by severity. */
  bySeverity: z.object({ P1: z.number().int().nonnegative(), P2: z.number().int().nonnegative(), P3: z.number().int().nonnegative() }),
});

export const exportSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  exportedAt: z.iso.datetime(),
  /** The filter that selected `issues` (suggested issues are never exported). */
  filter: z.object({
    status: z.array(z.enum(ISSUE_STATUSES)),
    severity: z.array(z.enum(SEVERITIES)).nullable(),
    category: z.string().nullable(),
    round: z.number().int().positive().nullable(),
    source: z.enum(ISSUE_SOURCES).nullable(),
    hasJira: z.boolean().nullable(),
  }),
  project: z.object({
    slug: z.string(),
    name: z.string(),
    url: z.string(),
    status: z.string(),
    currentRound: z.number().int().positive(),
    firstPassCompletedAt: isoOrNull,
    figma: z.object({ fileKey: z.string(), fileName: z.string(), url: z.string() }),
    device: z.object({ width: z.number(), viewportHeight: z.number() }),
  }),
  /** Whole project (not filtered), as on the dashboard. */
  counts,
  categories: z.array(z.object({ key: z.string(), name: z.string(), position: z.number().int().positive() })),
  screens: z.array(exportScreenSchema),
  issues: z.array(exportIssueSchema),
});

export type SnagExport = z.infer<typeof exportSchema>;
