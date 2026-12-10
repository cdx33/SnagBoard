import { z } from "zod";

/** Send to… (SPEC §9.1): templates live in `prompts/send/<id>.md`. Shared by the routes and the dialog. */

export const SEND_TEMPLATE_IDS = [
  "create-jira",
  "fix-in-cursor",
  "dev-handoff",
  "duplicates",
  "standup-summary",
  "client-summary",
  "feature-checklist",
  "claude-project-update",
  "triage",
] as const;
export type SendTemplateId = (typeof SEND_TEMPLATE_IDS)[number];

/** What data follows a template's instructions. */
export const SEND_DATA_KINDS = ["report", "tasks", "json", "features", "claude"] as const;
export type SendDataKind = (typeof SEND_DATA_KINDS)[number];

/**
 * B12: which data a template is written for — `send` (the data Copy adds), `zip` (an attached Export for Claude ZIP),
 * `live` (the live link `/p/<slug>/claude.md`). Front matter: one value or a comma list, e.g. `expects: live, zip`.
 */
export const SEND_EXPECTS = ["send", "zip", "live"] as const;
export type SendExpects = (typeof SEND_EXPECTS)[number];

export const SEND_EXPECTS_LABEL: Record<SendExpects, string> = {
  send: "the data Copy adds",
  zip: "an Export for Claude ZIP",
  live: "the live link",
};

const expectsSchema = z
  .string()
  .transform((v) => [...new Set(v.split(",").map((x) => x.trim()).filter(Boolean))])
  .pipe(z.array(z.enum(SEND_EXPECTS)).min(1));

export const sendTemplateMetaSchema = z.object({
  title: z.string().min(2).max(60),
  description: z.string().min(2).max(200),
  data: z.enum(SEND_DATA_KINDS),
  /** Handoffs record `lastSentAt`/`lastSentTo` on the sent issues. */
  track: z.boolean(),
  /** Default of "Only new or changed since last send". */
  onlyNew: z.boolean(),
  /** B11: offers a "Group by feature" checkbox (adds one instruction line). */
  groupByFeature: z.boolean().default(false),
  expects: expectsSchema,
});

export interface SendTemplateInfo extends z.infer<typeof sendTemplateMetaSchema> {
  id: SendTemplateId;
}

export interface SendTemplate extends SendTemplateInfo {
  /** The instructions (Markdown, without the front matter). */
  body: string;
}

export const sendTemplateIdSchema = z.enum(SEND_TEMPLATE_IDS);

export const recordSendBodySchema = z.object({
  template: sendTemplateIdSchema,
  numbers: z.array(z.number().int().positive()).min(1).max(1000),
});
export type RecordSendBody = z.infer<typeof recordSendBodySchema>;

/** Download formats of the dialog: md = the same text as Copy; csv / json = the data only. */
export const SEND_DOWNLOADS = ["md", "csv", "json"] as const;
export type SendDownload = (typeof SEND_DOWNLOADS)[number];

/** Splits `---\nkey: value\n---\nbody`. Values: strings, `true`/`false`. Returns null when there is no front matter. */
export function parseFrontMatter(text: string): { meta: Record<string, string | boolean>; body: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const meta: Record<string, string | boolean> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    const v = kv[2]!.trim();
    meta[kv[1]!] = v === "true" ? true : v === "false" ? false : v;
  }
  return { meta, body: m[2]!.trim() };
}

/** The line "Group by feature" adds to a template's instructions (SPEC §9.1). */
export const GROUP_BY_FEATURE_LINE =
  "- **Group by feature instead of by screen**: one section per **Feature** line value (feature name), issues without a feature last under \"Other\"; keep the platform split and the order inside each group.";

/** "Copy" text: the template's instructions, then the data. */
/**
 * B17: a template's `## Steps for you` section (Fix in Cursor), split off so a single task can carry the steps
 * inside it (SPEC §9.1). `steps` is null when the template has none.
 */
export function splitSteps(body: string): { intro: string; steps: string | null } {
  const m = /^## Steps for you\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(body);
  if (!m) return { intro: body, steps: null };
  const intro = `${body.slice(0, m.index)}${body.slice(m.index + m[0].length)}`.trim();
  return { intro, steps: m[1]!.trim() };
}

export function sendText(template: Pick<SendTemplate, "body">, data: string, opts: { groupByFeature?: boolean } = {}): string {
  const body = opts.groupByFeature ? `${template.body}\n${GROUP_BY_FEATURE_LINE}` : template.body;
  return `${body}\n\n---\n\n${data.trimEnd()}\n`;
}

/** Templates whose data is the feature checklist: issue scope and "only new" don't apply, nothing is recorded. */
export const isFeatureData = (t: Pick<SendTemplateInfo, "data">) => t.data === "features";

/** "Works with: the live link or an Export for Claude ZIP". */
export const expectsText = (t: Pick<SendTemplateInfo, "expects">) => t.expects.map((e) => SEND_EXPECTS_LABEL[e]).join(" or ");
