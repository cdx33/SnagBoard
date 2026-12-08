import type { ChangeField, ChangeRow, ChangeSet } from "@shared/changes-schema";
import { ISSUE_TYPE_LABEL, PLATFORM_LABEL, canTransition, type IssueStatus, type IssueType, type Platform } from "@shared/constants";
import { STATUS_WORD, snagId } from "@/lib/exports/format";
import { duplicateProblem, type DuplicateTarget } from "@/lib/issues/duplicates";
import { platformKeys, type PlatformState } from "@/lib/issues/platforms";
import type { ChangePreviewRow } from "./types";

/**
 * Paste from Claude (SPEC §9, PACKAGE-FORMAT §6): turns parsed `snag-changes@1` rows into one preview row per field
 * (status: per platform), with a warning wherever a row can't apply. Pure — the server loads the facts.
 */

export interface ChangeIssueFacts {
  number: number;
  version: number;
  status: IssueStatus;
  platformState: PlatformState;
  severity: "P1" | "P2" | "P3";
  type: IssueType | null;
  assignee: string | null;
  duplicateOf: number | null;
  jiraKey: string | null;
  deleted: boolean;
  /** Has live duplicates pointing at it. */
  hasDuplicates: boolean;
}

/** One applicable field change (what Apply writes and the batch summary records). */
export interface PlannedChange {
  rowId: string;
  number: number;
  field: ChangeField;
  platform: Platform | null;
  from: string | number | null;
  to: string | number | null;
}

export interface NewRowPreview {
  index: number;
  where: string | null;
  label: string;
  severity: string | null;
  error: string | null;
}

export const FIELD_LABEL: Record<ChangeField, string> = {
  severity: "Severity",
  type: "Type",
  assignee: "Assignee",
  duplicateOf: "Duplicate of",
  jiraKey: "Jira key",
  status: "Status",
};

export function valueText(field: ChangeField, v: string | number | null): string {
  if (v === null) return "—";
  if (field === "type") return ISSUE_TYPE_LABEL[v as IssueType] ?? String(v);
  if (field === "duplicateOf") return snagId(Number(v));
  if (field === "status") return STATUS_WORD[v as IssueStatus] ?? String(v);
  return String(v);
}

const rowId = (index: number, field: string, platform?: Platform | null) => `${index}:${field}${platform ? `:${platform}` : ""}`;

export function planChangeRows(input: {
  rows: readonly ChangeRow[];
  issues: ReadonlyMap<number, ChangeIssueFacts>;
  /** Facts about every number used as `duplicateOf`. */
  targets: ReadonlyMap<number, DuplicateTarget>;
  newRows: ReadonlyMap<number, NewRowPreview>;
}): { rows: ChangePreviewRow[]; planned: PlannedChange[] } {
  const out: (ChangePreviewRow & { change?: PlannedChange })[] = [];
  // Batch-aware duplicate rules: an issue marked here can't be a target, and one with new duplicates can't be marked.
  const markedHere = new Set<number>();
  const targetsHere = new Set<number>();
  for (const r of input.rows) {
    if (r.kind === "set" && r.set.duplicateOf !== undefined && r.set.duplicateOf !== null) {
      markedHere.add(r.issue);
      targetsHere.add(r.set.duplicateOf);
    }
  }

  for (const r of input.rows) {
    if (r.kind === "invalid") {
      out.push({ id: rowId(r.index, "invalid"), index: r.index, issue: r.issue, field: "invalid", platform: null, label: "Can't read this row", from: null, to: null, warning: r.error, needsTeam: false, where: null });
      continue;
    }
    if (r.kind === "new") {
      const n = input.newRows.get(r.index);
      out.push({
        id: rowId(r.index, "new"),
        index: r.index,
        issue: null,
        field: "new",
        platform: null,
        label: n?.label ?? `New suggestion: ${r.suggestion.elementName}`,
        from: null,
        to: n?.severity ?? r.suggestion.severity,
        warning: n ? n.error : "Couldn't check this suggestion.",
        needsTeam: false,
        where: n?.where ?? r.suggestion.screenKey,
      });
      continue;
    }
    const facts = input.issues.get(r.issue) ?? null;
    const base = { index: r.index, issue: r.issue, needsTeam: true, where: null };
    const issueWarning = !facts
      ? `${snagId(r.issue)} doesn't exist in this project.`
      : facts.deleted
        ? `${snagId(r.issue)} was deleted.`
        : facts.status === "suggested"
          ? `${snagId(r.issue)} is still suggested — accept it in the app first.`
          : null;
    for (const field of Object.keys(r.set) as (keyof ChangeSet)[]) {
      const value = r.set[field];
      if (value === undefined) continue;
      if (field === "status") {
        const wanted: [Platform | null, IssueStatus][] =
          typeof value === "string"
            ? facts && !issueWarning
              ? platformKeys(facts.platformState).map((p) => [p, value as IssueStatus])
              : [[null, value as IssueStatus]]
            : (Object.entries(value as Record<string, IssueStatus | undefined>).filter(([, v]) => v !== undefined) as [Platform, IssueStatus][]);
        const all = typeof value === "string";
        let anyDiffer = false;
        for (const [p, to] of wanted) {
          const entry = p && facts ? facts.platformState[p] : undefined;
          const from = entry?.status ?? null;
          const label = p ? `Status on ${PLATFORM_LABEL[p]}` : "Status";
          let warning = issueWarning;
          if (!warning && p && !entry) warning = `${snagId(r.issue)} isn't on ${PLATFORM_LABEL[p]}.`;
          if (!warning && from === to) {
            if (all) continue; // "resolved" for every platform: platforms already there are simply left alone
            warning = `Already ${STATUS_WORD[to]}.`;
          }
          if (!warning && from && !canTransition(from, to)) warning = `Can't go from ${STATUS_WORD[from]} to ${STATUS_WORD[to]}.`;
          anyDiffer = true;
          const id = rowId(r.index, "status", p);
          out.push({
            ...base,
            id,
            field: "status",
            platform: p,
            label,
            from: from ? STATUS_WORD[from] : null,
            to: STATUS_WORD[to],
            warning,
            ...(warning ? {} : { change: { rowId: id, number: r.issue, field: "status" as const, platform: p, from, to } }),
          });
        }
        if (all && !anyDiffer) {
          out.push({ ...base, id: rowId(r.index, "status"), field: "status", platform: null, label: "Status", from: null, to: STATUS_WORD[value as IssueStatus], warning: `Already ${STATUS_WORD[value as IssueStatus]}.` });
        }
        continue;
      }
      const to = value as string | number | null;
      const from = facts ? (facts[field] as string | number | null) : null;
      let warning = issueWarning;
      if (!warning && from === to) warning = to === null ? "Already empty." : `Already ${valueText(field, to)}.`;
      if (!warning && field === "duplicateOf" && to !== null) {
        const n = Number(to);
        warning =
          duplicateProblem({ number: r.issue, status: facts!.status, hasDuplicates: facts!.hasDuplicates || targetsHere.has(r.issue) }, n, input.targets.get(n) ?? null) ??
          (markedHere.has(n) ? `${snagId(n)} is marked as a duplicate in this paste too — point both at the same original.` : null);
      }
      const id = rowId(r.index, field);
      out.push({
        ...base,
        id,
        field,
        platform: null,
        label: FIELD_LABEL[field],
        from: facts ? valueText(field, from) : null,
        to: valueText(field, to),
        warning,
        ...(warning ? {} : { change: { rowId: id, number: r.issue, field, platform: null, from, to } }),
      });
    }
  }

  // The same issue + field (+ platform) twice: the later row wins.
  const seen = new Set<string>();
  for (let k = out.length - 1; k >= 0; k -= 1) {
    const row = out[k]!;
    if (row.issue === null || row.field === "new" || row.field === "invalid") continue;
    const key = `${row.issue}:${row.field}:${row.platform ?? ""}`;
    if (seen.has(key) && row.warning === null) {
      row.warning = "A later row changes this too — that one is used.";
      delete row.change;
    }
    seen.add(key);
  }
  return {
    rows: out.map((r) => {
      const { change, ...row } = r;
      void change;
      return row;
    }),
    planned: out.flatMap((r) => (r.change ? [r.change] : [])),
  };
}
