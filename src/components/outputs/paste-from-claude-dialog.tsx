"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { detectPasteFormat, parseChangesText, type PasteFormat } from "@shared/changes-schema";
import { UNDO_TOAST_MS } from "@shared/constants";
import { parseSuggestionsText, stripCodeFence } from "@shared/suggestions-schema";
import { UnlockForm } from "@/components/app/unlock-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError, getJson, postJson } from "@/lib/api-client";
import { rowCanApply, type ChangePreviewRow, type ChangesApplied, type ChangesUndone } from "@/lib/changes/types";
import { parseJiraKeys } from "@/lib/jira";
import { parseProposalLinks } from "@shared/venn";
import type { IssueDto } from "@/lib/issues/types";
import { ChangesTable, JiraTable, ProposalsTable, SuggestionsTable, type SuggestionPreviewRow } from "./paste-previews";

/** Undo one applied batch (button in the dialog result and in the toast). */
async function undoBatch(slug: string, batch: string, onChanged: () => void): Promise<void> {
  try {
    const res = await postJson<ChangesUndone>(`/api/p/${slug}/changes/undo`, { batch });
    const parts = [res.reverted > 0 ? `${res.reverted} change${res.reverted === 1 ? "" : "s"} undone` : null, res.rejected.length > 0 ? `${res.rejected.length} suggestion${res.rejected.length === 1 ? "" : "s"} removed` : null].filter(Boolean);
    toast.success(parts.join(" · ") || "Nothing left to undo", res.skipped.length > 0 ? { description: res.skipped.slice(0, 3).join(" ") } : undefined);
    onChanged();
  } catch (err) {
    toast.error(err instanceof Error && err.message ? err.message : "Couldn't undo. Try again.");
  }
}

const FORMAT_LABEL: Record<Exclude<PasteFormat, "unknown">, string> = {
  changes: "Changes (snag-changes@1)",
  suggestions: "Suggestions (snag-suggestions@1)",
  jira: "Jira keys",
  proposals: "Proposal links (SNAG-n → proposal <url>)",
};

type Preview =
  | { kind: "changes"; rows: ChangePreviewRow[]; note: string | null; team: boolean; versions: Record<string, number> }
  | { kind: "suggestions"; rows: SuggestionPreviewRow[]; valid: number }
  | { kind: "jira" }
  | { kind: "proposals" };

/**
 * "Paste from Claude" (SPEC §9): one dialog for `snag-changes@1`, `snag-suggestions@1`, Jira keys and (B19) proposal links
 * (`SNAG-n → proposal <url>`, from Cursor's Fix with Venn proposal answer). The format is
 * detected; Check shows a preview with warnings; nothing changes until Apply; a changes batch has one Undo.
 */
export function PasteFromClaudeDialog({
  open,
  onOpenChange,
  slug,
  isTeam,
  onChanged,
  hint = "any",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  isTeam: boolean;
  /** After anything was written (refresh lists). */
  onChanged: () => void;
  /** Opened as "Paste Jira keys": placeholder only; any format is still accepted. */
  hint?: "any" | "jira";
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [unlocked, setUnlocked] = useState(false);
  const [applied, setApplied] = useState<ChangesApplied | null>(null);
  const [issues, setIssues] = useState<IssueDto[] | null>(null);
  const format = useMemo(() => detectPasteFormat(text, { jiraFirst: hint === "jira" }), [text, hint]);
  const jira = useMemo(() => (format === "jira" ? parseJiraKeys(stripCodeFence(text)) : null), [format, text]);
  const proposals = useMemo(() => (format === "proposals" ? parseProposalLinks(text) : null), [format, text]);

  const team = isTeam || unlocked || (preview?.kind === "changes" && preview.team);

  // Jira keys and proposal links: the preview compares with the current issues.
  useEffect(() => {
    if (!open || (format !== "jira" && format !== "proposals") || issues) return;
    let cancelled = false;
    getJson<{ issues: IssueDto[] }>(`/api/p/${slug}/issues?status=all`)
      .then((r) => !cancelled && setIssues(r.issues))
      .catch(() => !cancelled && setError("Couldn't load the issues to check the numbers. Try again."));
    return () => {
      cancelled = true;
    };
  }, [open, format, issues, slug]);

  const reset = () => {
    setText("");
    setError(null);
    setPreview(null);
    setApplied(null);
    setPicked(new Set());
  };
  const edit = (value: string) => {
    setText(value);
    setPreview(null);
    setError(null);
    setApplied(null);
  };
  const body = (): Record<string, unknown> => JSON.parse(stripCodeFence(text)) as Record<string, unknown>;

  const check = async (asTeam = isTeam || unlocked) => {
    setError(null);
    if (format === "jira") {
      setPreview({ kind: "jira" });
      return;
    }
    if (format === "proposals") {
      setPreview({ kind: "proposals" });
      return;
    }
    if (format === "unknown") {
      setError("This isn't snag-changes@1, snag-suggestions@1, Jira keys or proposal links. Paste Claude's JSON block (or lines like #12 ABC-123 or SNAG-12 → proposal https://…).");
      return;
    }
    const parsed = format === "changes" ? parseChangesText(text) : parseSuggestionsText(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setBusy(true);
    try {
      if (format === "changes") {
        const res = await postJson<{ rows: ChangePreviewRow[]; note: string | null; team: boolean; versions: Record<string, number> }>(`/api/p/${slug}/changes?dryRun=1`, body());
        const t = res.team || asTeam;
        setPreview({ kind: "changes", ...res, team: t });
        setPicked(new Set(res.rows.filter((r) => rowCanApply(r, t)).map((r) => r.id)));
      } else {
        const res = await postJson<{ rows: SuggestionPreviewRow[]; valid: number }>(`/api/p/${slug}/suggestions?dryRun=1`, body());
        setPreview({ kind: "suggestions", ...res });
      }
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error && err.message ? err.message : "Couldn't check it. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const applyChanges = async () => {
    setBusy(true);
    try {
      const versions = preview?.kind === "changes" ? preview.versions : undefined;
      const res = await postJson<ChangesApplied>(`/api/p/${slug}/changes`, { ...body(), apply: [...picked], versions });
      setApplied(res);
      onChanged();
      const what = [res.applied > 0 ? `${res.applied} change${res.applied === 1 ? "" : "s"}` : null, res.created.length > 0 ? `${res.created.length} new suggestion${res.created.length === 1 ? "" : "s"}` : null].filter(Boolean).join(" + ");
      toast.success(`Applied ${what}`, { duration: UNDO_TOAST_MS, action: { label: "Undo", onClick: () => void undoBatch(slug, res.batch, onChanged) } });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) void check();
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't apply the changes. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const addSuggestions = async () => {
    setBusy(true);
    try {
      const res = await postJson<{ created: unknown[] }>(`/api/p/${slug}/suggestions`, body());
      toast.success(`Added ${res.created.length} ${res.created.length === 1 ? "suggestion" : "suggestions"}. Accept or reject them in the issue list.`);
      onChanged();
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't add the suggestions. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const byNumber = useMemo(() => new Map((issues ?? []).map((i) => [i.number, i])), [issues]);
  const jiraKnown = (jira?.entries ?? []).filter((e) => byNumber.has(e.number));
  const setKeys = async () => {
    setBusy(true);
    try {
      const keys = Object.fromEntries(jiraKnown.map((r) => [String(r.number), r.key]));
      const res = await postJson<{ updated: unknown[] }>(`/api/p/${slug}/jira-keys`, { keys });
      toast.success(`Set ${res.updated.length} Jira ${res.updated.length === 1 ? "key" : "keys"}`);
      onChanged();
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't set the Jira keys. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const proposalsToSet = (proposals?.links ?? []).filter((e) => byNumber.has(e.number) && byNumber.get(e.number)?.proposalUrl !== e.url);
  const setProposals = async () => {
    setBusy(true);
    try {
      const links = Object.fromEntries(proposalsToSet.map((r) => [String(r.number), r.url]));
      const res = await postJson<{ updated: unknown[] }>(`/api/p/${slug}/proposal-links`, { links });
      toast.success(`Set ${res.updated.length} proposal ${res.updated.length === 1 ? "link" : "links"}`);
      onChanged();
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't set the proposal links. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const needsUnlock =
    (preview?.kind === "changes" && !team && preview.rows.some((r) => r.needsTeam && r.warning === null)) || (preview?.kind === "jira" && !team);
  const pickedCount = preview?.kind === "changes" ? preview.rows.filter((r) => picked.has(r.id) && rowCanApply(r, team)).length : 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{hint === "jira" ? "Paste Jira keys" : "Paste from Claude"}</DialogTitle>
          <DialogDescription>
            Paste what Claude or Cursor answered: a <code>snag-changes@1</code> or <code>snag-suggestions@1</code> JSON block, Jira keys (<code>#12 ABC-123</code> per line) or proposal
            links (<code>SNAG-12 → proposal https://…</code>). You&apos;ll see a preview first.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          aria-label="Pasted text"
          value={text}
          onChange={(e) => edit(e.target.value)}
          placeholder={hint === "jira" ? "#12 ABC-123\n#13 ABC-124" : '{ "format": "snag-changes@1", "project": "…", "changes": [ … ] }'}
          className="max-h-48 min-h-32 font-mono text-xs"
          spellCheck={false}
        />
        {text.trim() !== "" ? (
          <p className="text-muted-foreground text-xs" data-testid="paste-format">
            {format === "unknown" ? "Format not recognised yet." : `Looks like: ${FORMAT_LABEL[format]}`}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}

        {preview?.kind === "changes" ? (
          <ChangesTable
            rows={preview.rows}
            note={preview.note}
            team={team}
            picked={picked}
            onToggle={(id, on) =>
              setPicked((prev) => {
                const next = new Set(prev);
                if (on) next.add(id);
                else next.delete(id);
                return next;
              })
            }
          />
        ) : null}
        {preview?.kind === "suggestions" ? <SuggestionsTable rows={preview.rows} valid={preview.valid} /> : null}
        {preview?.kind === "jira" && jira ? <JiraTable parsed={jira} issues={issues} byNumber={byNumber} /> : null}
        {preview?.kind === "proposals" && proposals ? <ProposalsTable parsed={proposals} issues={issues} byNumber={byNumber} /> : null}

        {needsUnlock && !applied ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
            <p className="mb-2 text-sm">Changes to existing issues need the team. Unlock to apply those rows — new suggestions can be added by anyone.</p>
            <UnlockForm
              onUnlocked={() => {
                setUnlocked(true);
                void check(true);
              }}
            />
          </div>
        ) : null}

        {applied ? (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm" data-testid="changes-applied">
            <span>
              Applied {applied.applied} change{applied.applied === 1 ? "" : "s"}
              {applied.created.length > 0 ? ` and ${applied.created.length} new suggestion${applied.created.length === 1 ? "" : "s"}` : ""}. The activity shows them as “via Claude”.
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void undoBatch(slug, applied.batch, onChanged).then(() => {
                  reset();
                  onOpenChange(false);
                });
              }}
            >
              Undo
            </Button>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {applied ? "Close" : "Cancel"}
          </Button>
          {applied ? null : preview?.kind === "changes" ? (
            <Button onClick={() => void applyChanges()} disabled={busy || pickedCount === 0}>
              Apply {pickedCount} {pickedCount === 1 ? "row" : "rows"}
            </Button>
          ) : preview?.kind === "suggestions" ? (
            <Button onClick={() => void addSuggestions()} disabled={busy || preview.valid === 0}>
              Add {preview.valid} {preview.valid === 1 ? "suggestion" : "suggestions"}
            </Button>
          ) : preview?.kind === "proposals" ? (
            <Button onClick={() => void setProposals()} disabled={busy || proposalsToSet.length === 0} data-testid="set-proposals">
              Set {proposalsToSet.length} {proposalsToSet.length === 1 ? "link" : "links"}
            </Button>
          ) : preview?.kind === "jira" ? (
            <Button onClick={() => void setKeys()} disabled={busy || !team || jiraKnown.length === 0}>
              Set {jiraKnown.length} {jiraKnown.length === 1 ? "key" : "keys"}
            </Button>
          ) : (
            <Button onClick={() => void check()} disabled={busy || text.trim() === ""}>
              Check
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
