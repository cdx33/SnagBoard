"use client";

import { cn } from "cn";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getJson, postJson } from "@/lib/api-client";
import { plural } from "@/lib/format";
import { REASON_LABEL, type DuplicateCandidates, type MarkDuplicateResult } from "@/lib/step/duplicates";

/**
 * Mark screen as duplicate (SPEC §6.3): pick the original (suggested ones first, with thumbnails), an optional note
 * and — when the screen has issues — whether they move to the original. The screen is hidden, not deleted.
 */
export function MarkDuplicateDialog({
  slug,
  screen,
  open,
  onOpenChange,
  onDone,
}: {
  slug: string;
  screen: { key: string; displayName: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (result: MarkDuplicateResult) => void;
}) {
  const [data, setData] = useState<{ key: string; value: DuplicateCandidates } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [move, setMove] = useState(true);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    getJson<DuplicateCandidates>(`/api/p/${slug}/s/${screen.key}/duplicate-candidates`, { signal: ctrl.signal })
      .then((value) => {
        setData({ key: screen.key, value });
        setPicked(value.candidates.find((c) => c.reason)?.key ?? null);
      })
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Couldn't load the screens.");
      });
    return () => ctrl.abort();
  }, [open, screen.key, slug]);

  const loaded = data?.key === screen.key ? data.value : null;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = loaded?.candidates ?? [];
    return q ? list.filter((c) => `${c.displayName} ${c.stateLabel ?? ""} ${c.categoryName}`.toLowerCase().includes(q)) : list;
  }, [loaded, query]);
  const issues = loaded?.issues ?? [];
  const original = loaded?.candidates.find((c) => c.key === picked) ?? null;

  const save = async () => {
    if (!original) return;
    setSaving(true);
    try {
      const result = await postJson<MarkDuplicateResult>(`/api/p/${slug}/s/${screen.key}/duplicate`, {
        original: original.key,
        note: note.trim() || null,
        moveIssues: issues.length > 0 ? move : true,
      });
      onOpenChange(false);
      onDone(result);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't hide the screen. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" data-testid="mark-duplicate-dialog">
        <DialogHeader>
          <DialogTitle>Mark “{screen.displayName}” as a duplicate</DialogTitle>
          <DialogDescription>
            It is hidden, not deleted: left out of navigation, counts and exports, and shown under its original on the map. You can unhide it any time.
          </DialogDescription>
        </DialogHeader>
        {error ? <p className="text-destructive text-sm">{error}</p> : null}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium" htmlFor="dup-search">
            Duplicate of
          </label>
          <Input id="dup-search" placeholder="Search screens" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          <div role="radiogroup" aria-label="Original screen" className="flex max-h-64 flex-col gap-1 overflow-y-auto rounded-lg border p-1" data-testid="dup-candidates">
            {!loaded ? <p className="text-muted-foreground p-2 text-sm">Loading screens…</p> : null}
            {loaded && shown.length === 0 ? <p className="text-muted-foreground p-2 text-sm">No screen matches.</p> : null}
            {shown.map((c) => (
              <label
                key={c.key}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md p-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-400",
                  c.key === picked ? "bg-indigo-50" : "hover:bg-neutral-50",
                )}
                data-testid="dup-candidate"
                data-key={c.key}
              >
                <input type="radio" name="dup-original" value={c.key} checked={c.key === picked} onChange={() => setPicked(c.key)} className="accent-indigo-600" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.thumbUrl} alt="" width={Math.round((c.thumbW / c.thumbH) * 40)} height={40} className="h-10 w-auto shrink-0 rounded border object-cover object-top" loading="lazy" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {c.displayName}
                    {c.stateLabel ? <span className="text-muted-foreground font-normal"> · {c.stateLabel}</span> : null}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">{c.categoryName}</span>
                </span>
                {c.reason ? <span className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-800">{REASON_LABEL[c.reason]}</span> : null}
              </label>
            ))}
          </div>
        </div>
        {issues.length > 0 ? (
          <fieldset className="flex flex-col gap-1.5 text-sm">
            <legend className="mb-1 font-medium">
              {plural(issues.length, "issue")} on this screen ({issues.map((i) => `#${i.number}`).join(", ")})
            </legend>
            <label className="flex items-start gap-2">
              <input type="radio" name="dup-move" checked={move} onChange={() => setMove(true)} className="mt-1 accent-indigo-600" data-testid="dup-move" />
              <span>
                Move issues to the original (same positions)
                <span className="text-muted-foreground block text-xs">
                  They keep their number, history and replies. Build-side issues go onto the original&apos;s current build shot; if it has none, this screen&apos;s shot is added to it.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="dup-move" checked={!move} onChange={() => setMove(false)} className="mt-1 accent-indigo-600" data-testid="dup-keep" />
              <span>
                Keep them on the hidden screen
                <span className="text-muted-foreground block text-xs">They are left out of counts and exports while the screen is hidden.</span>
              </span>
            </label>
          </fieldset>
        ) : null}
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Note (optional)</span>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder="Why it's a duplicate, e.g. same screen exported twice" />
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!original || saving} onClick={() => void save()} data-testid="dup-save">
            {original ? `Hide as duplicate of ${original.displayName}` : "Pick the original"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
