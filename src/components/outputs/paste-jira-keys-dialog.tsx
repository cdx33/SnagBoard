"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { getJson, postJson } from "@/lib/api-client";
import { parseJiraKeys } from "@/lib/jira";
import { firstLine } from "@/lib/issues/rules";
import type { IssueDto } from "@/lib/issues/types";
import { cn } from "@/lib/utils";

/**
 * "Paste Jira keys" (team, SPEC §9): lines like `#12 ABC-123` or JSON `{"12":"ABC-123"}` → preview → set.
 */
export function PasteJiraKeysDialog({
  open,
  onOpenChange,
  slug,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  onDone: (count: number) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<IssueDto[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  // The preview needs the current issues (to flag unknown numbers and show what changes).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getJson<{ issues: IssueDto[] }>(`/api/p/${slug}/issues?status=all`)
      .then((r) => {
        if (!cancelled) {
          setIssues(r.issues);
          setLoadError(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, slug]);

  const parsed = useMemo(() => parseJiraKeys(text), [text]);
  const byNumber = useMemo(() => new Map((issues ?? []).map((i) => [i.number, i])), [issues]);
  const rows = parsed.entries.map((e) => ({ ...e, issue: byNumber.get(e.number) ?? null }));
  const known = rows.filter((r) => r.issue);

  const apply = async () => {
    setBusy(true);
    try {
      const keys = Object.fromEntries(known.map((r) => [String(r.number), r.key]));
      const res = await postJson<{ updated: unknown[] }>(`/api/p/${slug}/jira-keys`, { keys });
      onDone(res.updated.length);
      setText("");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't set the Jira keys. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setText("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Paste Jira keys</DialogTitle>
          <DialogDescription>
            One line per issue, like <code>#12 ABC-123</code>, or JSON like <code>{`{"12":"ABC-123"}`}</code>. Issues with a key show it as a chip.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Jira keys"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"#12 ABC-123\n#13 ABC-124"}
          className="max-h-48 min-h-28 font-mono text-xs"
          spellCheck={false}
        />
        {loadError ? (
          <p role="alert" className="text-destructive text-sm">
            Couldn&apos;t load the issues to check the numbers. Close this and try again.
          </p>
        ) : null}
        {parsed.errors.length > 0 ? (
          <ul aria-label="Lines that can't be used" className="text-destructive flex flex-col gap-0.5 text-sm">
            {parsed.errors.map((e, i) => (
              <li key={i}>
                <code className="text-xs">{e.line}</code> — {e.message}
              </li>
            ))}
          </ul>
        ) : null}
        {rows.length > 0 ? (
          <div className="max-h-64 overflow-auto rounded-lg border">
            <table className="w-full text-left text-xs" aria-label="Jira keys preview">
              <thead className="text-muted-foreground sticky top-0 bg-neutral-50">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Issue</th>
                  <th className="px-2 py-1.5 font-medium">Element</th>
                  <th className="px-2 py-1.5 font-medium">Now</th>
                  <th className="px-2 py-1.5 font-medium">Jira key</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.number} className={cn(issues && !r.issue && "bg-red-50")}>
                    <td className="px-2 py-1.5 font-medium tabular-nums">#{r.number}</td>
                    <td className="px-2 py-1.5">{r.issue ? `${r.issue.elementName} — ${firstLine(r.issue.body, 50)}` : issues ? <span className="text-destructive">No issue with this number</span> : "…"}</td>
                    <td className="px-2 py-1.5">{r.issue?.jiraKey ?? "—"}</td>
                    <td className="px-2 py-1.5 font-medium">{r.key ?? "(clear)"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void apply()} disabled={busy || known.length === 0}>
            Set {known.length} {known.length === 1 ? "key" : "keys"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
