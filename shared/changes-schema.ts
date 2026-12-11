import { z } from "zod";
import { ISSUE_TYPES, LIMITS, SEVERITIES } from "./constants";
import { SUGGESTIONS_FORMAT, stripCodeFence, suggestionSchema, type Suggestion } from "./suggestions-schema";
import { looksLikeProposalLinks } from "./venn";

/** Changes from Claude — `snag-changes@1` (docs/PACKAGE-FORMAT.md §6, SPEC §9 Paste from Claude). */
export const CHANGES_FORMAT = "snag-changes@1";
export const CHANGES_MAX = 200;
export const CHANGES_NOTE_MAX = 500;

const JIRA_KEY = /^[A-Z][A-Z0-9_]+-\d{1,9}$/;
const settableStatus = z.enum(["open", "resolved", "wont_fix"]);

export const changeSetSchema = z
  .object({
    severity: z.enum(SEVERITIES).optional(),
    type: z.enum(ISSUE_TYPES).nullable().optional(),
    assignee: z.string().trim().min(LIMITS.assignee.min).max(LIMITS.assignee.max).nullable().optional(),
    duplicateOf: z.number().int().min(1).max(1_000_000).nullable().optional(),
    jiraKey: z
      .string()
      .trim()
      .toUpperCase()
      .regex(JIRA_KEY, "Jira key: use the form ABC-123")
      .nullable()
      .optional(),
    status: z
      .union([settableStatus, z.object({ ios: settableStatus.optional(), android: settableStatus.optional() }).strict()])
      .optional(),
  })
  .strict()
  .refine((s) => Object.values(s).some((v) => v !== undefined), "set: say what to change (severity, type, assignee, duplicateOf, jiraKey or status).");

export type ChangeSet = z.infer<typeof changeSetSchema>;
export type ChangeField = "severity" | "type" | "assignee" | "duplicateOf" | "jiraKey" | "status";
export const CHANGE_FIELDS: readonly ChangeField[] = ["severity", "type", "assignee", "duplicateOf", "jiraKey", "status"];

export const changeSchema = z.union([
  z.object({ issue: z.number().int().min(1), set: changeSetSchema }).strict(),
  z.object({ new: suggestionSchema }).strict(),
]);
export type Change = z.infer<typeof changeSchema>;

export const changesSchema = z.object({
  format: z.literal(CHANGES_FORMAT),
  project: z.string().min(1),
  note: z.string().trim().max(CHANGES_NOTE_MAX).optional(),
  changes: z.array(changeSchema).min(1).max(CHANGES_MAX),
});
export type ChangesPayload = z.infer<typeof changesSchema>;

// ---------- lenient parsing (per-row errors, like suggestions) ----------

export type ChangeRow =
  | { index: number; kind: "set"; issue: number; set: ChangeSet; error: null }
  | { index: number; kind: "new"; suggestion: Suggestion; error: null }
  | { index: number; kind: "invalid"; issue: number | null; error: string };

export type ParsedChanges = { ok: false; error: string } | { ok: true; project: string; note: string | null; rows: ChangeRow[] };

function message(err: { issues: readonly { path: PropertyKey[]; message: string }[] }): string {
  const first = err.issues[0];
  if (!first) return "Invalid change.";
  const where = first.path.length ? `${first.path.map(String).join(".")}: ` : "";
  return `${where}${first.message}`;
}

export function parseChanges(input: unknown): ParsedChanges {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { ok: false, error: "Expected a JSON object with format, project and changes." };
  const o = input as Record<string, unknown>;
  if (o.format !== CHANGES_FORMAT) return { ok: false, error: `format must be "${CHANGES_FORMAT}".` };
  if (typeof o.project !== "string" || o.project === "") return { ok: false, error: "project: add the project's link code (the 12 characters after /p/)." };
  if (o.note !== undefined && (typeof o.note !== "string" || o.note.trim().length > CHANGES_NOTE_MAX)) {
    return { ok: false, error: `note: text of at most ${CHANGES_NOTE_MAX} characters.` };
  }
  if (!Array.isArray(o.changes) || o.changes.length === 0) return { ok: false, error: "No changes in the list." };
  if (o.changes.length > CHANGES_MAX) return { ok: false, error: `At most ${CHANGES_MAX} changes per paste.` };
  const rows = o.changes.map((raw, index): ChangeRow => {
    const issue = typeof raw === "object" && raw !== null && typeof (raw as { issue?: unknown }).issue === "number" ? (raw as { issue: number }).issue : null;
    if (typeof raw === "object" && raw !== null && "new" in raw) {
      const r = suggestionSchema.safeParse((raw as { new: unknown }).new);
      return r.success ? { index, kind: "new", suggestion: r.data, error: null } : { index, kind: "invalid", issue: null, error: `new.${message(r.error)}` };
    }
    const r = changeSchema.safeParse(raw);
    if (!r.success) return { index, kind: "invalid", issue, error: message(r.error) };
    return "issue" in r.data ? { index, kind: "set", issue: r.data.issue, set: r.data.set, error: null } : { index, kind: "new", suggestion: r.data.new, error: null };
  });
  const note = typeof o.note === "string" && o.note.trim() ? o.note.trim() : null;
  return { ok: true, project: o.project, note, rows };
}

/** What a Paste from Claude text is (SPEC §9): changes, suggestions, Jira keys or proposal links (B19). */
export type PasteFormat = "changes" | "suggestions" | "jira" | "proposals" | "unknown";

/**
 * `jiraFirst` (the dialog opened as "Paste Jira keys"): text that isn't JSON counts as Jira keys when any line looks
 * like one, so the preview can list the lines it can't use.
 */
export function detectPasteFormat(text: string, opts: { jiraFirst?: boolean } = {}): PasteFormat {
  const found = detectStrict(text);
  if (found !== "unknown" || !opts.jiraFirst) return found;
  // (proposal lines were already found by detectStrict)
  const body = stripCodeFence(text);
  return !body.startsWith("{") && body.split(/\r?\n/).some((l) => /^\s*(#|SNAG-)?\d+\b/i.test(l)) ? "jira" : "unknown";
}

function detectStrict(text: string): PasteFormat {
  const body = stripCodeFence(text);
  if (body === "") return "unknown";
  if (body.startsWith("{")) {
    try {
      const json: unknown = JSON.parse(body);
      if (typeof json === "object" && json !== null && !Array.isArray(json)) {
        const format = (json as { format?: unknown }).format;
        if (format === CHANGES_FORMAT) return "changes";
        if (format === SUGGESTIONS_FORMAT) return "suggestions";
        if (format === undefined && Object.keys(json).length > 0 && Object.keys(json).every((k) => /^(#|SNAG-)?\d+$/i.test(k.trim()))) return "jira";
        if ("changes" in json) return "changes";
        if ("suggestions" in json) return "suggestions";
      }
    } catch {
      return "unknown";
    }
    return "unknown";
  }
  // B19: `SNAG-12 → proposal <url>` lines anywhere in Claude's answer (checked before Jira keys: both start with a number).
  if (looksLikeProposalLinks(body)) return "proposals";
  const lines = body.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length > 0 && lines.every((l) => /^\s*(#|SNAG-)?\d+\b/i.test(l))) return "jira";
  return "unknown";
}

/** Text from the paste box → parsed changes. */
export function parseChangesText(text: string): ParsedChanges {
  const body = stripCodeFence(text);
  if (body === "") return { ok: false, error: "Paste the JSON first." };
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch (err) {
    return { ok: false, error: `That isn't valid JSON (${err instanceof Error ? err.message : "parse error"}).` };
  }
  return parseChanges(json);
}

