"use client";

import { SeverityChip } from "@/components/issues/thread-popover";
import { Checkbox } from "@/components/ui/checkbox";
import { rowCanApply, type ChangePreviewRow } from "@/lib/changes/types";
import { whereText } from "@/lib/exports/format";
import type { ParsedProposalLinks } from "@shared/venn";
import type { ParsedJiraKeys } from "@/lib/jira";
import type { IssueDto } from "@/lib/issues/types";
import { firstLine } from "@/lib/issues/rules";
import { cn } from "@/lib/utils";

/** Preview tables of the Paste from Claude dialog (SPEC §9). */

const th = "px-2 py-1.5 font-medium";
const td = "px-2 py-1.5";

export function ChangesTable({
  rows,
  note,
  team,
  picked,
  onToggle,
}: {
  rows: ChangePreviewRow[];
  note: string | null;
  team: boolean;
  picked: ReadonlySet<string>;
  onToggle: (id: string, on: boolean) => void;
}) {
  const ok = rows.filter((r) => rowCanApply(r, team)).length;
  const locked = rows.filter((r) => r.warning === null && !rowCanApply(r, team)).length;
  const skipped = rows.filter((r) => r.warning !== null).length;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {note ? (
        <p className="text-sm">
          Note: <q>{note}</q>
        </p>
      ) : null}
      <p className="text-sm" aria-live="polite">
        <strong>{ok}</strong> can be applied
        {locked > 0 ? (
          <>
            , <strong className="text-amber-700">{locked}</strong> need the team
          </>
        ) : null}
        {skipped > 0 ? (
          <>
            , <strong className="text-destructive">{skipped}</strong> will be skipped
          </>
        ) : null}
        .
      </p>
      <div className="max-h-72 overflow-auto rounded-lg border">
        <table className="w-full text-left text-xs" aria-label="Changes preview">
          <thead className="text-muted-foreground sticky top-0 bg-neutral-50">
            <tr>
              <th className={th}>
                <span className="sr-only">Apply</span>
              </th>
              <th className={th}>Issue</th>
              <th className={th}>Change</th>
              <th className={th}>Now</th>
              <th className={th}>New</th>
              <th className={th}>Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => {
              const can = rowCanApply(r, team);
              const needsTeam = r.warning === null && !can;
              return (
                <tr key={r.id} className={cn("align-top", r.warning && "bg-red-50", needsTeam && "bg-amber-50")} data-testid={can ? "change-ok" : needsTeam ? "change-team" : "change-skip"}>
                  <td className={td}>
                    <Checkbox
                      aria-label={`Apply row ${r.index + 1}: ${r.label}`}
                      checked={can && picked.has(r.id)}
                      disabled={!can}
                      onCheckedChange={(v) => onToggle(r.id, v === true)}
                    />
                  </td>
                  <td className={cn(td, "font-medium tabular-nums")}>{r.issue !== null ? `#${r.issue}` : "new"}</td>
                  <td className={td}>
                    {r.label}
                    {r.where ? <span className="text-muted-foreground block">{r.where}</span> : null}
                  </td>
                  <td className={td}>{r.from ?? "—"}</td>
                  <td className={cn(td, "font-medium")}>{r.to ?? "—"}</td>
                  <td className={cn(td, "max-w-64")}>
                    {r.warning ? <span className="text-destructive font-medium">{r.warning}</span> : needsTeam ? <span className="font-medium text-amber-700">Needs team — unlock below</span> : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export interface SuggestionPreviewRow {
  index: number;
  ok: boolean;
  error: string | null;
  screenKey: string | null;
  screenName: string | null;
  target: "design" | "build" | null;
  shape: "pin" | "box" | null;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  elementName: string | null;
  body: string | null;
  severity: "P1" | "P2" | "P3" | null;
}

function position(r: SuggestionPreviewRow): string {
  if (!r.target || !r.shape || r.x === null || r.y === null) return "—";
  return whereText({ target: r.target, shape: r.shape, x: r.x, y: r.y, w: r.w, h: r.h });
}

export function SuggestionsTable({ rows, valid }: { rows: SuggestionPreviewRow[]; valid: number }) {
  const skipped = rows.filter((r) => !r.ok).length;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-sm" aria-live="polite">
        <strong>{valid}</strong> can be added
        {skipped > 0 ? (
          <>
            , <strong className="text-destructive">{skipped}</strong> will be skipped
          </>
        ) : null}
        . Nothing is counted until a person accepts a suggestion.
      </p>
      <div className="max-h-72 overflow-auto rounded-lg border">
        <table className="w-full text-left text-xs" aria-label="Suggestions preview">
          <thead className="text-muted-foreground sticky top-0 bg-neutral-50">
            <tr>
              <th className={th}>#</th>
              <th className={th}>Screen</th>
              <th className={th}>Element</th>
              <th className={th}>Severity</th>
              <th className={th}>What&apos;s wrong</th>
              <th className={th}>Position</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.index} className={cn("align-top", !r.ok && "bg-red-50")} data-testid={r.ok ? "suggestion-ok" : "suggestion-error"}>
                <td className={cn(td, "tabular-nums")}>{r.index + 1}</td>
                <td className={td}>{r.screenName ?? r.screenKey ?? "—"}</td>
                <td className={td}>{r.elementName ?? "—"}</td>
                <td className={td}>{r.severity ? <SeverityChip severity={r.severity} /> : "—"}</td>
                <td className={cn(td, "max-w-72")}>{r.ok ? firstLine(r.body ?? "", 120) : <span className="text-destructive font-medium">{r.error}</span>}</td>
                <td className={cn(td, "whitespace-nowrap")}>{position(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function JiraTable({ parsed, issues, byNumber }: { parsed: ParsedJiraKeys; issues: IssueDto[] | null; byNumber: ReadonlyMap<number, IssueDto> }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {parsed.errors.length > 0 ? (
        <ul aria-label="Lines that can't be used" className="text-destructive flex flex-col gap-0.5 text-sm">
          {parsed.errors.map((e, i) => (
            <li key={i}>
              <code className="text-xs">{e.line}</code> — {e.message}
            </li>
          ))}
        </ul>
      ) : null}
      {parsed.entries.length > 0 ? (
        <div className="max-h-64 overflow-auto rounded-lg border">
          <table className="w-full text-left text-xs" aria-label="Jira keys preview">
            <thead className="text-muted-foreground sticky top-0 bg-neutral-50">
              <tr>
                <th className={th}>Issue</th>
                <th className={th}>Element</th>
                <th className={th}>Now</th>
                <th className={th}>Jira key</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {parsed.entries.map((r) => {
                const issue = byNumber.get(r.number) ?? null;
                return (
                  <tr key={r.number} className={cn(issues && !issue && "bg-red-50")}>
                    <td className={cn(td, "font-medium tabular-nums")}>#{r.number}</td>
                    <td className={td}>{issue ? `${issue.elementName} — ${firstLine(issue.body, 50)}` : issues ? <span className="text-destructive">No issue with this number</span> : "…"}</td>
                    <td className={td}>{issue?.jiraKey ?? "—"}</td>
                    <td className={cn(td, "font-medium")}>{r.key ?? "(clear)"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

/** B19: proposal links preview — issue, element, current link → new link. Unknown numbers are marked and skipped. */
export function ProposalsTable({ parsed, issues, byNumber }: { parsed: ParsedProposalLinks; issues: IssueDto[] | null; byNumber: ReadonlyMap<number, IssueDto> }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {parsed.errors.length > 0 ? (
        <ul aria-label="Lines that can't be used" className="text-destructive flex flex-col gap-0.5 text-sm">
          {parsed.errors.map((e, i) => (
            <li key={i}>
              <code className="text-xs">{e.line}</code> — {e.message}
            </li>
          ))}
        </ul>
      ) : null}
      {parsed.ignored > 0 ? <p className="text-muted-foreground text-xs">{parsed.ignored} other {parsed.ignored === 1 ? "line" : "lines"} ignored.</p> : null}
      {parsed.links.length > 0 ? (
        <div className="max-h-64 overflow-auto rounded-lg border">
          <table className="w-full text-left text-xs" aria-label="Proposal links preview">
            <thead className="text-muted-foreground sticky top-0 bg-neutral-50">
              <tr>
                <th className={th}>Issue</th>
                <th className={th}>Element</th>
                <th className={th}>Now</th>
                <th className={th}>Proposal link</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {parsed.links.map((r) => {
                const issue = byNumber.get(r.number) ?? null;
                return (
                  <tr key={r.number} className={cn(issues && !issue && "bg-red-50")}>
                    <td className={cn(td, "font-medium tabular-nums")}>#{r.number}</td>
                    <td className={td}>{issue ? `${issue.elementName} — ${firstLine(issue.body, 50)}` : issues ? <span className="text-destructive">No issue with this number</span> : "…"}</td>
                    <td className={cn(td, "max-w-48 truncate")}>{issue?.proposalUrl ?? "—"}</td>
                    <td className={cn(td, "max-w-64 truncate font-medium")} title={r.url}>
                      {issue?.proposalUrl === r.url ? "(unchanged)" : r.url}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
