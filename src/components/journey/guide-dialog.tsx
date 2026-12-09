"use client";

import { cn } from "cn";
import { ArrowRightIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { STAGE_IDS, STAGE_TITLE, type StageId } from "@/lib/journey/types";
import { GUIDE_STAGES } from "./guide-content";

/**
 * "How Snagboard works" (SPEC §8.5): the 8 stages, each with a small drawing and one sentence; the current one is marked.
 * `onExportClaude` shows the Export for Claude link where that dialog is available.
 */
export function GuideDialog({
  open,
  onOpenChange,
  current,
  onExportClaude,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  current?: StageId | null;
  onExportClaude?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        data-testid="guide"
      >
        <DialogHeader>
          <DialogTitle>How Snagboard works</DialogTitle>
          <DialogDescription>
            A project moves through eight stages. The dashboard shows where it
            is and the next step; a new round takes it back to screenshots and
            re-check.
          </DialogDescription>
        </DialogHeader>
        <ol className="grid gap-2 sm:grid-cols-2">
          {STAGE_IDS.map((id, i) => {
            const g = GUIDE_STAGES[id];
            const now = id === current;
            return (
              <li
                key={id}
                aria-current={now ? "step" : undefined}
                className={cn(
                  "flex gap-3 rounded-lg border p-3",
                  now ? "border-indigo-600 bg-indigo-50/60" : "bg-white",
                )}
              >
                <div
                  aria-hidden
                  className="flex h-12 w-20 shrink-0 items-center justify-center gap-1 rounded-md bg-neutral-100 text-neutral-500"
                >
                  {g.picture.map((Icon, k) => (
                    <span key={k} className="flex items-center gap-1">
                      {k > 0 ? (
                        <ArrowRightIcon className="size-2.5 opacity-60" />
                      ) : null}
                      <Icon className="size-4" />
                    </span>
                  ))}
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium">
                    {i + 1}. {STAGE_TITLE[id]}
                    {id === "features" ? (
                      <span className="text-muted-foreground font-normal">
                        {" "}
                        · optional
                      </span>
                    ) : null}
                    {now ? (
                      <span className="font-normal text-indigo-700">
                        {" "}
                        · you are here
                      </span>
                    ) : null}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {g.text}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-sm">
          <span>Working with Claude:</span>
          {onExportClaude ? (
            <button
              type="button"
              className="font-medium text-indigo-700 underline-offset-2 hover:underline"
              onClick={onExportClaude}
            >
              Export for Claude
            </button>
          ) : null}
          <a
            href="/docs/claude-project.md"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-indigo-700 underline-offset-2 hover:underline"
          >
            Claude Project instructions
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
