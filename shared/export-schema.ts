import { z } from "zod";
import { ISSUE_SHAPES, ISSUE_SOURCES, ISSUE_STATUSES, ISSUE_TARGETS, ISSUE_TYPES, PLATFORMS, SEVERITIES, VARIANT_KINDS } from "./constants";
import { issueElementSchema } from "./element";
import { expectedSpecsSchema } from "./expected-specs";
import { visualFactsSchema } from "./visual-facts";
import { FEATURE_KINDS, FEATURE_STATUSES } from "./features";

/**
 * Machine-readable export — `snag-export@9` (SPEC §9; @2 = per-platform data, B09; @3 = issue `type` + `expectedSpecs`, B10;
 * @4 = issue `feature` + project `features[]`, B11;
 * @5 = issue `duplicateOf` + `duplicates`, B12; @6 = issue `visualFacts`, B14;
 * @7 = issue `element` + `links.figmaNode`, B16;
 * @8 = issue `expectedConfirmed` + `autoData`, `hiddenScreens[]`, B17;
 * @9 = issue `proposalUrl`, B19). Served by `GET /api/p/[slug]/export.json`.
 */
export const EXPORT_FORMAT = "snag-export@9";

const platform = z.enum(PLATFORMS);
const perPlatform = <T extends z.ZodType>(t: T) => z.object({ ios: t, android: t });

const isoOrNull = z.iso.datetime().nullable();

export const exportBuildShotSchema = z.object({
  platform,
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
  /** Reviewed per platform. */
  reviewed: perPlatform(z.boolean()),
  /** The current (latest) build shot per platform, or null. */
  buildShots: perPlatform(exportBuildShotSchema.nullable()),
  /** Side-by-side design/build tiles (`compare.png?tile=N&platform=…`) per enabled platform, one URL per tile. */
  compareUrls: z.object({ ios: z.array(z.string()).optional(), android: z.array(z.string()).optional() }),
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
  /** The build shot the issue was created on (when it is still that platform's current one). */
  buildShotUrl: z.string().nullable(),
  buildPlatform: platform.nullable(),
  severity: z.enum(SEVERITIES),
  /** Overall: open if open on any platform (SPEC §5). */
  status: z.enum(ISSUE_STATUSES),
  platforms: z.array(
    z.object({
      platform,
      status: z.enum(ISSUE_STATUSES),
      resolvedAt: isoOrNull,
      resolvedBy: z.string().nullable(),
      lastConfirmedRound: z.number().int().positive().nullable(),
      /** Own position on this platform's build shot (0..1), when it was moved there. */
      place: z.object({ x: z.number(), y: z.number(), w: z.number().nullable(), h: z.number().nullable() }).nullable(),
    }),
  ),
  source: z.enum(ISSUE_SOURCES),
  elementName: z.string(),
  body: z.string(),
  /** The attached Expected as one line (B17: only when attached; no computed fallback). */
  expected: z.string().nullable(),
  /** B17: false while `expected` is auto data, not confirmed by a person ("Expected (unconfirmed)"). */
  expectedConfirmed: z.boolean(),
  /** B10: the attached Expected specs (frame px). B17: per element kind; attached only by a person's click. */
  expectedSpecs: expectedSpecsSchema.nullable(),
  /** B17: fields attached automatically before B17 and not confirmed yet; null = none. */
  autoData: z.object({ expected: z.literal(true).optional(), feature: z.literal(true).optional() }).nullable(),
  /** B16: the design node the issue is about, with its spec "from Figma"; null = none (older issues, typed names). */
  element: issueElementSchema.nullable(),
  /** B14: measured on the build shot (SPEC §9.4); null = design-side or not measured yet. */
  visualFacts: visualFactsSchema.nullable(),
  /** B10: optional issue type. */
  type: z.enum(ISSUE_TYPES).nullable(),
  /** B11: the linked catalogue feature. */
  feature: z.object({ key: z.string(), name: z.string(), kind: z.enum(FEATURE_KINDS) }).nullable(),
  /** B12: number of the original when this is a duplicate (SPEC §5). */
  duplicateOf: z.number().int().positive().nullable(),
  /** B12: numbers of the issues marked as duplicates of this one. */
  duplicates: z.array(z.number().int().positive()),
  roundCreated: z.number().int().positive(),
  jiraKey: z.string().nullable(),
  /** B19: the Venn proposal's review URL. */
  proposalUrl: z.string().nullable(),
  assignee: z.string().nullable(),
  lastSentAt: isoOrNull,
  lastSentTo: z.string().nullable(),
  authorName: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** Crop per platform the issue is on. */
  links: z.object({
    snag: z.string(),
    figma: z.string(),
    /** B16: link to the element's node; null without one. */
    figmaNode: z.string().nullable(),
    crop: z.object({ ios: z.string().optional(), android: z.string().optional() }),
  }),
  replies: z.array(exportReplySchema),
});

const statCounts = z.object({
  open: z.number().int().nonnegative(),
  persisting: z.number().int().nonnegative(),
  notRechecked: z.number().int().nonnegative(),
  newThisRound: z.number().int().nonnegative(),
  resolved: z.number().int().nonnegative(),
  resolvedThisRound: z.number().int().nonnegative(),
  wontFix: z.number().int().nonnegative(),
  suggested: z.number().int().nonnegative(),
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
  /** The same numbers per platform. */
  byPlatform: z.object({ ios: statCounts.optional(), android: statCounts.optional() }),
});

const featurePlatform = z.object({
  status: z.enum(FEATURE_STATUSES),
  statesChecked: z.number().int().nonnegative(),
  statesTotal: z.number().int().nonnegative(),
  /** Names of the ticked states. */
  checked: z.array(z.string()),
});

/** B11: a project feature and its checklist per enabled platform (SPEC §8.1). */
export const exportFeatureSchema = z.object({
  key: z.string(),
  name: z.string(),
  kind: z.enum(FEATURE_KINDS),
  vendor: z.string().nullable(),
  platforms: z.object({ ios: featurePlatform.optional(), android: featurePlatform.optional() }),
  statesToCheck: z.array(z.string()),
  /** Screen keys where it appears. */
  screens: z.array(z.string()),
  /** Numbers of linked open issues. */
  openIssues: z.array(z.number().int().positive()),
  assignee: z.string().nullable(),
  notes: z.string().nullable(),
});

export const exportSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  exportedAt: z.iso.datetime(),
  /** The filter that selected `issues` (suggested issues are never exported). */
  filter: z.object({
    status: z.array(z.enum(ISSUE_STATUSES)),
    severity: z.array(z.enum(SEVERITIES)).nullable(),
    type: z.array(z.enum([...ISSUE_TYPES, "none"])).nullable(),
    category: z.string().nullable(),
    round: z.number().int().positive().nullable(),
    source: z.enum(ISSUE_SOURCES).nullable(),
    hasJira: z.boolean().nullable(),
    platform: platform.nullable(),
    assignee: z.string().nullable(),
    feature: z.array(z.string()).nullable(),
    numbers: z.array(z.number().int().positive()).nullable(),
  }),
  project: z.object({
    slug: z.string(),
    name: z.string(),
    url: z.string(),
    status: z.string(),
    currentRound: z.number().int().positive(),
    platforms: z.array(platform),
    firstPassCompletedAt: isoOrNull,
    figma: z.object({ fileKey: z.string(), fileName: z.string(), url: z.string() }),
    device: z.object({ width: z.number(), viewportHeight: z.number() }),
  }),
  /** Whole project (not filtered, except by `platform`), as on the dashboard. */
  counts,
  categories: z.array(z.object({ key: z.string(), name: z.string(), position: z.number().int().positive() })),
  screens: z.array(exportScreenSchema),
  issues: z.array(exportIssueSchema),
  /** B11: every project feature (not narrowed by the filter). */
  features: z.array(exportFeatureSchema),
  /** B17: screens hidden as duplicates (SPEC §6.3) — not in `screens`, counts or `issues`. */
  hiddenScreens: z.array(
    z.object({
      key: z.string(),
      displayName: z.string(),
      stateLabel: z.string().nullable(),
      duplicateOf: z.string(),
      duplicateOfName: z.string(),
      note: z.string().nullable(),
      markedAt: isoOrNull,
      markedBy: z.string().nullable(),
      stepUrl: z.string(),
    }),
  ),
});

export type SnagExport = z.infer<typeof exportSchema>;
