"use client";

import { CopyIcon, DownloadIcon, ImageIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LIMITS } from "@shared/constants";
import { getJson, postJson } from "@/lib/api-client";
import { copyImage, copyText } from "@/lib/clipboard";
import { plural } from "@/lib/format";
import { chunks, cursorZipPath, sendApiPath, type SendScope } from "@/lib/send/scope";

interface Prepared {
  key: string;
  text: string;
  numbers: number[];
}

const cardPath = (slug: string, n: number) => `/api/p/${slug}/issues/${n}/card.png`;

function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Fix in Cursor (SPEC §9.1): the `snag-tasks@7` task(s) for one issue, a selection, a screen or a feature, with
 * Copy task · Copy image (one issue) · Download (.md + .png, or a ZIP for several). Copy task and Download mark the
 * issues sent (`fix-in-cursor`); Copy image doesn't.
 */
export function FixInCursorDialog({
  slug,
  scope,
  open,
  onOpenChange,
  title,
  readOnly = false,
}: {
  slug: string;
  scope: SendScope;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the scope is, e.g. "SNAG-12", "3 selected issues", "Open issues on PDP". */
  title: string;
  readOnly?: boolean;
}) {
  const path = sendApiPath(slug, scope, "fix-in-cursor", false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const ready = prepared?.key === path ? prepared : null;
  const error = failed?.key === path ? failed.message : null;

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    getJson<{ text: string; numbers: number[] }>(path, { signal: ctrl.signal })
      .then((r) => setPrepared({ key: path, text: r.text, numbers: r.numbers }))
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setFailed({ key: path, message: err instanceof Error && err.message ? err.message : "Couldn't prepare the task. Try again." });
      });
    return () => ctrl.abort();
  }, [open, path]);

  const numbers = ready?.numbers ?? [];
  const single = numbers.length === 1 ? numbers[0]! : null;
  const tooMany = numbers.length > LIMITS.cursorZipIssues;

  const record = async (how: string) => {
    const what = single !== null ? `SNAG-${single}` : plural(numbers.length, "task");
    if (readOnly || numbers.length === 0) {
      toast.success(`${how} ${what}`);
      return;
    }
    try {
      for (const part of chunks(numbers)) await postJson(`/api/p/${slug}/sends`, { template: "fix-in-cursor", numbers: part });
      toast.success(`${how} ${what}`, { description: "Marked as sent to Fix in Cursor." });
    } catch {
      toast.warning(`${how} ${what}`, { description: "Couldn't mark them as sent." });
    }
  };

  const onCopyTask = () => {
    if (!ready) return;
    void copyText(ready.text, null, "Couldn't copy. Use Download instead.").then(async (ok) => {
      if (ok) await record("Copied");
    });
  };
  const onCopyImage = () => {
    if (single === null) return;
    void copyImage(cardPath(slug, single), `SNAG-${single}.png`, "Image", "Cursor");
  };
  const onDownload = () => {
    if (!ready || numbers.length === 0) return;
    if (single !== null) {
      const href = URL.createObjectURL(new Blob([ready.text], { type: "text/markdown;charset=utf-8" }));
      download(href, `SNAG-${single}.md`);
      window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
      download(cardPath(slug, single), `SNAG-${single}.png`);
    } else {
      download(cursorZipPath(slug, numbers), "");
    }
    void record("Downloaded");
  };

  const preview = ready ? ready.text.split("\n").slice(0, 60).join("\n") : "";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" data-testid="fix-in-cursor-dialog">
        <DialogHeader>
          <DialogTitle>Fix in Cursor</DialogTitle>
          <DialogDescription>
            {title}
            {ready ? ` · ${plural(numbers.length, "task")}` : ""}. Paste the task into Cursor&apos;s agent and attach the image. Duplicates are left out.
          </DialogDescription>
        </DialogHeader>
        <p className="text-muted-foreground text-xs" aria-live="polite">
          {error ?? (ready ? (numbers.length === 0 ? "No open issues to fix here." : "Preview — the first lines of the task:") : "Preparing…")}
        </p>
        {ready && numbers.length > 0 ? (
          <pre data-testid="cursor-preview" className="max-h-72 overflow-auto rounded-lg border bg-neutral-50 p-3 text-xs whitespace-pre-wrap">
            {preview}
          </pre>
        ) : null}
        {tooMany ? (
          <p className="text-xs text-amber-800">
            Download takes at most {LIMITS.cursorZipIssues} issues; Copy task works for all {numbers.length}.
          </p>
        ) : null}
        <p className="text-muted-foreground text-xs">
          Tip: add the{" "}
          <Link href={`/p/${slug}/cursor-rules`} className="underline underline-offset-2">
            Cursor rules
          </Link>{" "}
          to the app repo once, so Cursor compares first and reports before it changes code.
        </p>
        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" disabled={!ready || numbers.length === 0 || tooMany} onClick={onDownload} data-testid="cursor-download">
            <DownloadIcon /> {single !== null ? "Download .md + .png" : "Download ZIP"}
          </Button>
          {single !== null ? (
            <Button variant="outline" onClick={onCopyImage} data-testid="cursor-copy-image">
              <ImageIcon /> Copy image
            </Button>
          ) : null}
          <Button disabled={!ready || numbers.length === 0} onClick={onCopyTask} data-testid="cursor-copy-task">
            <CopyIcon /> Copy task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
