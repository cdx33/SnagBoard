"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { requestJson } from "@/lib/api-client";
import { BUILD_SHOTS_NEEDED, DEFAULT_DUPLICATE_OPTIONS, defaultCopyName, type DuplicateOptions, type DuplicateStatus } from "@/lib/duplicate/schemas";
import { PROJECT_NAME_MAX } from "@/lib/import/schemas";

/** A copy that was started but isn't finished: the dialog opens straight on its progress and carries on. */
export interface ResumeCopy {
  projectId: string;
  slug: string;
  name: string;
}

type Phase = "form" | "copying" | "done";

/**
 * "Duplicate project…" (SPEC §10.1, team). Step 1 creates the copy's database rows; step 2 asks the server, again and
 * again, to copy the stored files until it says done. Closing the dialog stops the loop; the copy can be resumed from
 * the projects list (or its own page) and carries on from where it stopped.
 */
export function DuplicateDialog({
  open,
  onClose,
  source,
  resume = null,
}: {
  open: boolean;
  onClose: () => void;
  source: { id: string; name: string };
  resume?: ResumeCopy | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(defaultCopyName(source.name));
  const [options, setOptions] = useState<DuplicateOptions>(DEFAULT_DUPLICATE_OPTIONS);
  const [phase, setPhase] = useState<Phase>("form");
  const [status, setStatus] = useState<DuplicateStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  async function copyFiles(first: DuplicateStatus, token: number) {
    let current = first;
    setError(null);
    setPhase("copying");
    setStatus(current);
    try {
      while (!current.done) {
        if (run.current !== token) return;
        current = (await requestJson<{ copy: DuplicateStatus }>("POST", `/api/projects/${current.projectId}/copy`)).copy;
        if (run.current !== token) return;
        setStatus(current);
      }
      setPhase("done");
      router.refresh();
      toast.success(`Copied “${current.name}”`);
    } catch (err) {
      if (run.current !== token) return;
      setError(err instanceof Error ? err.message : "Could not copy the files.");
    }
  }

  // Resuming: start copying files as soon as the dialog opens on an unfinished copy.
  useEffect(() => {
    if (!open || !resume) return;
    const token = ++run.current;
    void copyFiles({ projectId: resume.projectId, slug: resume.slug, name: resume.name, done: false, copied: 0, total: 0, missing: 0 }, token);
    const runs = run;
    return () => {
      runs.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resume?.projectId]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const token = ++run.current;
    setError(null);
    setPhase("copying");
    setStatus(null);
    try {
      const { copy } = await requestJson<{ copy: DuplicateStatus }>("POST", `/api/projects/${source.id}/duplicate`, { name, options });
      router.refresh();
      await copyFiles(copy, token);
    } catch (err) {
      setPhase("form");
      setError(err instanceof Error ? err.message : "Could not duplicate the project.");
    }
  }

  function close() {
    run.current++;
    if (phase === "copying") router.refresh();
    onClose();
    // Back to a clean form for next time (unless a copy is still running: it resumes from the card).
    setPhase("form");
    setStatus(null);
    setError(null);
  }

  const set = (patch: Partial<DuplicateOptions>) => setOptions((o) => ({ ...o, ...patch }));
  const percent = status && status.total > 0 ? Math.min(100, Math.round((status.copied / status.total) * 100)) : 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) close();
        else {
          setName(defaultCopyName(source.name));
          setOptions(DEFAULT_DUPLICATE_OPTIONS);
        }
      }}
    >
      <DialogContent>
        {phase === "form" && !resume ? (
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Duplicate project</DialogTitle>
              <DialogDescription>
                Makes a separate project with its own link and its own copy of every image, so deleting either one never affects the other.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`dup-name-${source.id}`}>Name</Label>
              <Input id={`dup-name-${source.id}`} value={name} maxLength={PROJECT_NAME_MAX} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-sm font-medium">Include</legend>
              <Option id="dup-issues" checked={options.issues} onChange={(v) => set({ issues: v, ...(v ? { buildShots: true } : {}) })} label="Issues and replies" hint="Same numbers, statuses and history." />
              <Option
                id="dup-shots"
                checked={options.buildShots}
                disabled={options.issues}
                onChange={(v) => set({ buildShots: v })}
                label="Build shots"
                hint={options.issues ? BUILD_SHOTS_NEEDED : "Screenshots of the built app, with their alignment."}
              />
              <Option id="dup-progress" checked={options.progress} onChange={(v) => set({ progress: v })} label="Reviews, rounds and features" hint="Reviewed ticks, the current round, feature statuses." />
            </fieldset>
            <p className="text-muted-foreground text-sm">The copy starts with the Claude key switched off.</p>
            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={name.trim() === ""}>
                Duplicate
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="flex flex-col gap-4" data-testid="duplicate-progress">
            <DialogHeader>
              <DialogTitle>{phase === "done" ? "Copy ready" : "Copying…"}</DialogTitle>
              <DialogDescription>
                {phase === "done"
                  ? `“${status?.name ?? name}” is ready.`
                  : "Copying images on the server. You can close this and carry on later: the copy resumes from the projects list."}
              </DialogDescription>
            </DialogHeader>
            <Progress value={phase === "done" ? 100 : percent} aria-label="Copy progress" />
            <p className="text-muted-foreground text-sm" aria-live="polite">
              {status && status.total > 0 ? `${Math.min(status.copied, status.total)} of ${status.total} files` : phase === "done" ? "All files copied." : "Starting…"}
              {status && status.missing > 0 ? ` · ${status.missing} missing in the original were skipped` : ""}
            </p>
            {error ? (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              {phase === "done" && status ? (
                <Button asChild>
                  <Link href={`/p/${status.slug}`}>Open the copy</Link>
                </Button>
              ) : error && status ? (
                <Button
                  onClick={() => {
                    setError(null);
                    void copyFiles(status, ++run.current);
                  }}
                >
                  Try again
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={close}>
                {phase === "done" ? "Close" : "Close — carry on later"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Option({ id, checked, onChange, label, hint, disabled }: { id: string; checked: boolean; onChange: (v: boolean) => void; label: string; hint: string; disabled?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
      <div className="flex flex-col">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-muted-foreground text-xs">{hint}</span>
      </div>
    </div>
  );
}
