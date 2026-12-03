"use client";

import { CameraIcon, CheckIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { StepCategory, StepScreen } from "@/lib/step/types";

/** Simple map: every screen by category, click to jump. B06 replaces it with the thumbnail map. */
export function MapDialog({
  open,
  onOpenChange,
  categories,
  screens,
  currentKey,
  onGo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: StepCategory[];
  screens: StepScreen[];
  currentKey: string;
  onGo: (key: string) => void;
}) {
  const reviewed = screens.filter((s) => s.reviewedAt).length;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Map</DialogTitle>
          <DialogDescription>
            {reviewed} / {screens.length} screens reviewed. Click a screen to go there.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => {
            const list = screens.filter((s) => s.categoryId === c.id);
            if (list.length === 0) return null;
            return (
              <section key={c.id} aria-label={c.name} className="flex flex-col gap-1">
                <h3 className="text-muted-foreground px-2 text-xs font-medium tracking-wide uppercase">{c.name}</h3>
                <ul className="flex flex-col">
                  {list.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        aria-current={s.key === currentKey ? "page" : undefined}
                        onClick={() => onGo(s.key)}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-neutral-100 aria-[current]:bg-indigo-50 aria-[current]:font-medium"
                      >
                        <span className="flex w-4 justify-center">
                          {s.reviewedAt ? <CheckIcon className="size-4 text-emerald-600" aria-label="Reviewed" /> : null}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {s.displayName}
                          {s.stateLabel ? <span className="text-muted-foreground"> · {s.stateLabel}</span> : null}
                        </span>
                        {s.buildShot ? <CameraIcon className="text-muted-foreground size-3.5" aria-label="Has a build shot" /> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
