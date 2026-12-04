"use client";

import { useState } from "react";
import { toast } from "sonner";
import { parseSuggestionsText, stripCodeFence } from "@shared/suggestions-schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { SeverityChip } from "@/components/issues/thread-popover";
import { ApiRequestError, postJson } from "@/lib/api-client";
import { whereText } from "@/lib/exports/format";
import { firstLine } from "@/lib/issues/rules";
import { cn } from "@/lib/utils";

interface PreviewRow {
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

interface Preview {
  rows: PreviewRow[];
  valid: number;
}

function position(r: PreviewRow): string {
  if (!r.target || !r.shape || r.x === null || r.y === null) return "—";
  return whereText({ target: r.target, shape: r.shape, x: r.x, y: r.y, w: r.w, h: r.h });
}

/**
 * "Paste Claude suggestions" (SPEC §9): paste the `snag-suggestions@1` JSON → preview table with errors →
 * "Add N suggestions". They are created as suggested issues that a person must accept.
 */
export function PasteSuggestionsDialog({
  open,
  onOpenChange,
  slug,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  /** Called after suggestions were created, with how many. */
  onAdded: (count: number) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  const reset = () => {
    setText("");
    setError(null);
    setPreview(null);
  };
  const change = (value: string) => {
    setText(value);
    setPreview(null);
    setError(null);
  };

  const url = `/api/p/${slug}/suggestions`;
  const body = (): unknown => JSON.parse(stripCodeFence(text));

  const check = async () => {
    const parsed = parseSuggestionsText(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setPreview(await postJson<Preview>(`${url}?dryRun=1`, body()));
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error && err.message ? err.message : "Couldn't check the suggestions. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    setBusy(true);
    try {
      const res = await postJson<{ created: unknown[] }>(url, body());
      onAdded(res.created.length);
      reset();
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 422) setPreview(null);
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't add the suggestions. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const skipped = preview ? preview.rows.filter((r) => !r.ok) : [];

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
          <DialogTitle>Paste Claude suggestions</DialogTitle>
          <DialogDescription>
            Paste the JSON Claude wrote (format <code>snag-suggestions@1</code>). Nothing is counted until a person accepts a suggestion.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          aria-label="Suggestions JSON"
          value={text}
          onChange={(e) => change(e.target.value)}
          placeholder='{ "format": "snag-suggestions@1", "project": "…", "suggestions": [ … ] }'
          className="max-h-48 min-h-32 font-mono text-xs"
          spellCheck={false}
        />
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}

        {preview ? (
          <div className="flex min-w-0 flex-col gap-2">
            <p className="text-sm" aria-live="polite">
              <strong>{preview.valid}</strong> can be added{skipped.length > 0 ? <>, <strong className="text-destructive">{skipped.length}</strong> will be skipped</> : null}.
            </p>
            <div className="max-h-72 overflow-auto rounded-lg border">
              <table className="w-full text-left text-xs" aria-label="Suggestions preview">
                <thead className="text-muted-foreground sticky top-0 bg-neutral-50">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">#</th>
                    <th className="px-2 py-1.5 font-medium">Screen</th>
                    <th className="px-2 py-1.5 font-medium">Element</th>
                    <th className="px-2 py-1.5 font-medium">Severity</th>
                    <th className="px-2 py-1.5 font-medium">What&apos;s wrong</th>
                    <th className="px-2 py-1.5 font-medium">Position</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {preview.rows.map((r) => (
                    <tr key={r.index} className={cn("align-top", !r.ok && "bg-red-50")} data-testid={r.ok ? "suggestion-ok" : "suggestion-error"}>
                      <td className="px-2 py-1.5 tabular-nums">{r.index + 1}</td>
                      <td className="px-2 py-1.5">{r.screenName ?? r.screenKey ?? "—"}</td>
                      <td className="px-2 py-1.5">{r.elementName ?? "—"}</td>
                      <td className="px-2 py-1.5">{r.severity ? <SeverityChip severity={r.severity} /> : "—"}</td>
                      <td className="max-w-72 px-2 py-1.5">
                        {r.ok ? firstLine(r.body ?? "", 120) : <span className="text-destructive font-medium">{r.error}</span>}
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap">{position(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          {preview ? (
            <Button onClick={() => void add()} disabled={busy || preview.valid === 0}>
              Add {preview.valid} {preview.valid === 1 ? "suggestion" : "suggestions"}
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
