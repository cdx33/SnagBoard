import { z } from "zod";
import { AUTO_DATA_FIELDS, ISSUE_SHAPES, ISSUE_SOURCES, ISSUE_STATUSES, ISSUE_TARGETS, ISSUE_TYPES, LIMITS, PLATFORMS, SEVERITIES, type IssueShape } from "@shared/constants";
import { screenKeySchema } from "@shared/package-schema";
import { expectedSpecsSchema } from "@shared/expected-specs";
import { issueElementSchema } from "@shared/element";
import { jiraKeySchema } from "@/lib/jira";
import { proposalUrlSchema } from "@shared/venn";

/** Request contracts for `/api/p/[slug]/issues…` (B05). Used by the API routes and the step view. */

const EPS = 1e-6;
const unit = z.number().min(0).max(1);

export const elementNameSchema = z
  .string()
  .trim()
  .min(LIMITS.elementName.min, `Element: use at least ${LIMITS.elementName.min} characters`)
  .max(LIMITS.elementName.max, `Element: use at most ${LIMITS.elementName.max} characters`);

/** Plain text, line breaks kept; only outer whitespace is trimmed. */
export const issueBodySchema = z
  .string()
  .trim()
  .min(LIMITS.issueBody.min, `Describe what's wrong in at least ${LIMITS.issueBody.min} characters`)
  .max(LIMITS.issueBody.max, `Keep it under ${LIMITS.issueBody.max} characters`);

export const replyTextSchema = z
  .string()
  .trim()
  .min(LIMITS.replyBody.min, "Write a reply first")
  .max(LIMITS.replyBody.max, `Keep it under ${LIMITS.replyBody.max} characters`);

export const platformSchema = z.enum(PLATFORMS);

/** Optional issue type (SPEC §1). */
export const issueTypeSchema = z.enum(ISSUE_TYPES);

/** Free-text assignee (SPEC §4); empty clears it. */
export const assigneeSchema = z
  .string()
  .trim()
  .max(LIMITS.assignee.max, `Assignee: use at most ${LIMITS.assignee.max} characters`)
  .transform((v) => (v === "" ? null : v))
  .pipe(z.string().min(LIMITS.assignee.min, `Assignee: use at least ${LIMITS.assignee.min} characters`).nullable());

export const geometrySchema = z.object({
  x: unit,
  y: unit,
  w: unit.nullable(),
  h: unit.nullable(),
});
export type GeometryInput = z.infer<typeof geometrySchema>;

/** Pins have no size; boxes have a size that stays inside the image. Returns an error message or null. */
export function geometryProblem(shape: IssueShape, g: GeometryInput): string | null {
  if (shape === "pin") return g.w === null && g.h === null ? null : "A pin has no width or height.";
  if (g.w === null || g.h === null || g.w <= 0 || g.h <= 0) return "A box needs a width and height.";
  if (g.x + g.w > 1 + EPS || g.y + g.h > 1 + EPS) return "The box must stay inside the image.";
  return null;
}

/** A catalogue feature id (uuid). */
export const featureIdSchema = z.uuid("Unknown feature.");

export const createIssueBodySchema = z
  .object({
    screenKey: screenKeySchema,
    target: z.enum(ISSUE_TARGETS),
    buildShotId: z.string().min(1).max(64).nullable().optional(),
    shape: z.enum(ISSUE_SHAPES),
    x: unit,
    y: unit,
    w: unit.nullable().optional(),
    h: unit.nullable().optional(),
    /** B17: optional — the server uses the element's name, else the first words of the description. */
    elementName: elementNameSchema.optional(),
    body: issueBodySchema,
    severity: z.enum(SEVERITIES).default("P2"),
    /** The platform shown when it was created. Required when the project checks two platforms. */
    platform: platformSchema.optional(),
    /** Optional issue type (SPEC §6.2). */
    type: issueTypeSchema.nullable().optional(),
    /**
     * B17: sent only when a person attached the Expected suggestion (SPEC §6.2). With a node element the server
     * builds it from the element's spec for its kind; without one this value (annotation-based) is stored.
     */
    expectedSpecs: expectedSpecsSchema.nullable().optional(),
    /** B16: the design node the issue is about (SPEC §4 `element`). */
    element: issueElementSchema.nullable().optional(),
    /** The catalogue feature the issue belongs to (SPEC §6.2 "Feature"). */
    featureId: featureIdSchema.nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const problem = geometryProblem(v.shape, { x: v.x, y: v.y, w: v.w ?? null, h: v.h ?? null });
    if (problem) ctx.addIssue({ code: "custom", message: problem, path: ["w"] });
    if (v.target === "build" && !v.buildShotId) ctx.addIssue({ code: "custom", message: "Missing build shot.", path: ["buildShotId"] });
    if (v.target === "design" && v.buildShotId) ctx.addIssue({ code: "custom", message: "Design issues have no build shot.", path: ["buildShotId"] });
  });
export type CreateIssueBody = z.infer<typeof createIssueBodySchema>;

export const versionSchema = z.number().int().positive();

export const patchIssueBodySchema = z
  .object({
    /** Required, except when the body only sets `jiraKey` and/or `proposalUrl` (SPEC §9). */
    version: versionSchema.optional(),
    elementName: elementNameSchema.optional(),
    /** B16 retarget: the new element (`null` clears it). B17: removes an attached Expected unless `expectedSpecs` is sent too. */
    element: issueElementSchema.nullable().optional(),
    /** B17: attach the Expected suggestion (built on the server from the element) or `null` to remove it. */
    expectedSpecs: expectedSpecsSchema.nullable().optional(),
    /** B17: a person keeps an auto-attached value (SPEC §6.2 Auto data). */
    confirmAuto: z.enum(AUTO_DATA_FIELDS).optional(),
    body: issueBodySchema.optional(),
    severity: z.enum(SEVERITIES).optional(),
    geometry: geometrySchema.optional(),
    /** With `geometry` on a build issue's other platform: the build shot the pin was dragged on. */
    buildShotId: z.string().min(1).max(64).optional(),
    status: z.enum(ISSUE_STATUSES).optional(),
    /** Scope of `status` / `geometry` (SPEC §5). Without it, `status` applies to every platform where allowed. */
    platform: platformSchema.optional(),
    /** "Also on <platform>" / "Remove from <platform>". */
    alsoOn: platformSchema.optional(),
    removeFrom: platformSchema.optional(),
    assignee: assigneeSchema.optional(),
    /** `null` clears the type. */
    type: issueTypeSchema.nullable().optional(),
    restore: z.literal(true).optional(),
    /** `null` unlinks the feature. */
    featureId: featureIdSchema.nullable().optional(),
    /** Team only. `null` clears the key. */
    jiraKey: jiraKeySchema.nullable().optional(),
    /** B19: the Venn proposal review URL (anyone with the link); `null` removes it (team only). */
    proposalUrl: proposalUrlSchema.nullable().optional(),
    /** Number of the original issue (SPEC §5); `null` = not a duplicate. */
    duplicateOf: z.number().int().min(1).max(1_000_000).nullable().optional(),
    /**
     * B13: a person confirms the severity (SPEC §4). The UI sends it with every severity change and with
     * "Confirm severity"; a severity change without it (Claude, scripts) leaves the severity unconfirmed.
     */
    severityConfirmed: z.literal(true).optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.elementName !== undefined ||
      v.element !== undefined ||
      v.expectedSpecs !== undefined ||
      v.confirmAuto !== undefined ||
      v.body !== undefined ||
      v.severity !== undefined ||
      v.geometry !== undefined ||
      v.status !== undefined ||
      v.alsoOn !== undefined ||
      v.removeFrom !== undefined ||
      v.assignee !== undefined ||
      v.type !== undefined ||
      v.restore !== undefined ||
      v.featureId !== undefined ||
      v.jiraKey !== undefined ||
      v.proposalUrl !== undefined ||
      v.duplicateOf !== undefined ||
      v.severityConfirmed !== undefined,
    "Nothing to change.",
  )
  .refine(
    (v) =>
      v.version !== undefined ||
      ((v.jiraKey !== undefined || v.proposalUrl !== undefined) &&
        v.elementName === undefined &&
        v.element === undefined &&
        v.expectedSpecs === undefined &&
        v.confirmAuto === undefined &&
        v.body === undefined &&
        v.severity === undefined &&
        v.geometry === undefined &&
        v.status === undefined &&
        v.alsoOn === undefined &&
        v.removeFrom === undefined &&
        v.assignee === undefined &&
        v.type === undefined &&
        v.restore === undefined &&
        v.featureId === undefined &&
        v.duplicateOf === undefined &&
        v.severityConfirmed === undefined),
    { message: "version is required (it may be left out only when the request just sets jiraKey and/or proposalUrl).", path: ["version"] },
  );
export type PatchIssueBody = z.infer<typeof patchIssueBodySchema>;

export const versionBodySchema = z.object({ version: versionSchema });

/** Re-check "Still there" on one platform (optional when the project checks one). */
export const stillThereBodySchema = z.object({ version: versionSchema, platform: platformSchema.optional() });

/** Bulk accept / reject of a screen's suggestions (team). `undo` = the numbers the toast puts back. */
export const bulkSuggestionsBodySchema = z
  .object({ undo: z.array(z.number().int().positive()).max(1000).optional() })
  .optional();

/** B13 bulk "Confirm severity" on a selection (link holder). */
export const confirmSeverityBodySchema = z.object({
  numbers: z.array(z.number().int().positive()).min(1).max(LIMITS.numbersPerRequest),
});

export const replyBodySchema = z.object({ body: replyTextSchema });

export const restoreBodySchema = z.object({ restore: z.literal(true) });

// ---------- list filters (SPEC §9 names, reused by the dashboard and exports) ----------

const csv = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.enum(values)));

const boolParam = z.enum(["true", "false", "1", "0"]).transform((v) => v === "true" || v === "1");

export const listIssuesQuerySchema = z.object({
  screen: screenKeySchema.optional(),
  /** Comma list, or "all" (the default: every non-deleted status). */
  status: z.union([z.literal("all"), csv(ISSUE_STATUSES)]).optional(),
  severity: csv(SEVERITIES).optional(),
  /** Comma list of issue types; `none` = issues without a type. */
  type: csv([...ISSUE_TYPES, "none"] as const).optional(),
  category: z.string().min(1).max(200).optional(),
  round: z.coerce.number().int().positive().optional(),
  source: z.enum(ISSUE_SOURCES).optional(),
  hasJira: boolParam.optional(),
  /** With `status`, the status on this platform is matched (SPEC §9). */
  platform: platformSchema.optional(),
  /** Case-insensitive exact name. */
  assignee: z.string().trim().min(1).max(LIMITS.assignee.max).optional(),
  /** Comma list of feature keys (SPEC §9); `none` = issues without a feature. */
  feature: z
    .string()
    .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.string().regex(/^[a-z0-9-]{1,80}$/, "Feature keys look like gwp")).min(1).max(100))
    .optional(),
  /** B13: `false` = open P1/P2 whose severity no person confirmed yet (the triage filter). */
  confirmed: boolParam.optional(),
  /** B17: `true` = issues with unconfirmed auto data; `false` = without. */
  autoData: boolParam.optional(),
  /** Comma list of issue numbers (a selection, or a Send's "only new"). */
  numbers: z
    .string()
    .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean).map(Number))
    .pipe(z.array(z.number().int().positive()).min(1).max(LIMITS.numbersPerRequest))
    .optional(),
});
export type ListIssuesQuery = z.infer<typeof listIssuesQuerySchema>;

/** URLSearchParams → plain object (empty values dropped) for `listIssuesQuerySchema`. */
export function searchParamsObject(params: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of params) if (v !== "") out[k] = v;
  return out;
}

/** Bulk Jira keys (team): `{ "keys": { "12": "ABC-123", "13": null } }` — `null` clears. */
export const jiraKeysBodySchema = z.object({
  keys: z
    .record(z.string().regex(/^\d{1,9}$/, "Issue numbers look like 12"), jiraKeySchema.nullable())
    .refine((r) => Object.keys(r).length > 0, "No keys to set.")
    .refine((r) => Object.keys(r).length <= 500, "At most 500 keys at once."),
});
export type JiraKeysBody = z.infer<typeof jiraKeysBodySchema>;

/** B19: `POST /api/p/[slug]/proposal-links` — `{ "links": { "12": "https://…" } }` (Paste from Claude write-back). */
export const proposalLinksBodySchema = z.object({
  links: z
    .record(z.string().regex(/^\d{1,9}$/, "Issue numbers look like 12"), proposalUrlSchema)
    .refine((r) => Object.keys(r).length > 0 && Object.keys(r).length <= 1000, "Send 1 to 1000 links."),
});
export type ProposalLinksBody = z.infer<typeof proposalLinksBodySchema>;
