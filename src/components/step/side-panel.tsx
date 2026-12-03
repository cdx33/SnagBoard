"use client";

import { cn } from "cn";
import { ArrowRightIcon, CheckIcon, MessageSquareIcon, PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { StepPrefs } from "@/hooks/use-project-prefs";

/** Side panel (SPEC §6.1): Issues | Specs tabs, collapsible, primary "Mark reviewed & next" at the bottom. */
export function SidePanel({
  prefs,
  setPrefs,
  specs,
  issues,
  footer,
  narrow,
}: {
  prefs: StepPrefs;
  setPrefs: (change: Partial<StepPrefs>) => void;
  specs: ReactNode;
  /** B05 renders the issue list here; until then the empty state. */
  issues?: ReactNode;
  footer: ReactNode;
  narrow: boolean;
}) {
  if (!prefs.panelOpen && !narrow) {
    return (
      <div className="flex w-10 shrink-0 flex-col items-center border-l bg-white py-2">
        <Button variant="ghost" size="icon-sm" aria-label="Show side panel" onClick={() => setPrefs({ panelOpen: true })}>
          <PanelRightOpenIcon />
        </Button>
      </div>
    );
  }
  return (
    <aside aria-label="Side panel" className={cn("flex shrink-0 flex-col bg-white", narrow ? "border-t" : "w-80 border-l")}>
      <Tabs
        value={prefs.panelTab}
        onValueChange={(v) => setPrefs({ panelTab: v === "specs" ? "specs" : "issues" })}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <TabsList>
            <TabsTrigger value="issues">Issues</TabsTrigger>
            <TabsTrigger value="specs">Specs</TabsTrigger>
          </TabsList>
          {narrow ? null : (
            <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Hide side panel" onClick={() => setPrefs({ panelOpen: false })}>
              <PanelRightCloseIcon />
            </Button>
          )}
        </div>
        <TabsContent value="issues" className="min-h-0 flex-1 overflow-y-auto">
          {issues ?? (
            <div className="text-muted-foreground flex flex-col items-center gap-2 px-6 py-12 text-center text-sm">
              <MessageSquareIcon className="size-6" />
              No issues on this screen yet — click the design to add one.
            </div>
          )}
        </TabsContent>
        <TabsContent value="specs" className="min-h-0 flex-1 overflow-y-auto">
          {specs}
        </TabsContent>
      </Tabs>
      <div className="border-t p-3">{footer}</div>
    </aside>
  );
}

/** "Mark reviewed & next" — the primary action at the end of a step. */
export function ReviewFooter({
  reviewed,
  isLast,
  readOnly,
  onReviewNext,
  onNext,
  onToggleReviewed,
}: {
  reviewed: boolean;
  isLast: boolean;
  readOnly: boolean;
  onReviewNext: () => void;
  onNext: () => void;
  onToggleReviewed: () => void;
}) {
  if (readOnly) {
    return (
      <Button variant="outline" className="w-full" onClick={onNext} disabled={isLast}>
        Next screen <ArrowRightIcon />
      </Button>
    );
  }
  if (isLast) {
    return (
      <Button className="w-full" variant={reviewed ? "outline" : "default"} onClick={onToggleReviewed} disabled={reviewed}>
        <CheckIcon /> {reviewed ? "Reviewed — this is the last screen" : "Mark reviewed"}
      </Button>
    );
  }
  return reviewed ? (
    <Button variant="outline" className="w-full" onClick={onNext}>
      Next screen <ArrowRightIcon />
    </Button>
  ) : (
    <Button className="w-full" onClick={onReviewNext}>
      <CheckIcon /> Mark reviewed &amp; next
    </Button>
  );
}
