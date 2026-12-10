"use client";

import { cn } from "cn";
import { ArrowRightIcon, CheckIcon, PanelRightCloseIcon, PanelRightOpenIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { StepPrefs } from "@/hooks/use-project-prefs";

/** Side panel (SPEC §6.1): Issues | Specs | Notes tabs, collapsible, primary "Mark reviewed & next" at the bottom. */
export function SidePanel({
  prefs,
  setPrefs,
  specs,
  notes,
  noteCount,
  issues,
  issueCount,
  footer,
  narrow,
  inspector,
  top,
  notice,
}: {
  /** The next-step banner (SPEC §6.1): above everything, so the canvas never shifts. */
  notice?: ReactNode;
  prefs: StepPrefs;
  setPrefs: (change: Partial<StepPrefs>) => void;
  specs: ReactNode;
  /** Design notes (Notes tab). */
  notes: ReactNode;
  /** Number of design notes (tab badge). */
  noteCount: number;
  /** This screen's issue list. */
  issues: ReactNode;
  /** Open issues on this screen (tab label). */
  issueCount: number;
  footer: ReactNode;
  narrow: boolean;
  /** Inspector card, pinned at the very top while the panel is open (SPEC §6.1). */
  inspector?: ReactNode;
  /** Pinned above the tabs (the re-check list); keeps the panel open while shown. */
  top?: ReactNode;
}) {
  if (!prefs.panelOpen && !narrow && !top) {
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
      {narrow ? null : notice}
      {inspector}
      {top}
      <Tabs
        value={prefs.panelTab}
        onValueChange={(v) => setPrefs({ panelTab: v === "specs" || v === "notes" ? v : "issues" })}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <TabsList data-tour="side-panel">
            <TabsTrigger value="issues">
              Issues
              {issueCount > 0 ? (
                <span className="rounded-full bg-indigo-100 px-1.5 text-[11px] font-semibold text-indigo-800 tabular-nums" aria-label={`${issueCount} open`}>
                  {issueCount}
                </span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="specs">Specs</TabsTrigger>
            <TabsTrigger value="notes" title="Design notes from Figma">
              Notes
              {noteCount > 0 ? (
                <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900 tabular-nums" aria-label={`${noteCount} design notes`}>
                  {noteCount}
                </span>
              ) : null}
            </TabsTrigger>
          </TabsList>
          {narrow ? null : (
            <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Hide side panel" onClick={() => setPrefs({ panelOpen: false })}>
              <PanelRightCloseIcon />
            </Button>
          )}
        </div>
        <TabsContent value="issues" className="min-h-0 flex-1 overflow-y-auto">
          {issues}
        </TabsContent>
        <TabsContent value="specs" className="min-h-0 flex-1 overflow-y-auto">
          {specs}
        </TabsContent>
        <TabsContent value="notes" className="min-h-0 flex-1 overflow-y-auto">
          {notes}
        </TabsContent>
      </Tabs>
      <div className="border-t p-3">{footer}</div>
    </aside>
  );
}

/** Where the review goes next, in words ("Android on this screen", "CART"). */
export type ReviewNextLabel = { kind: "platform" | "screen"; text: string } | null;

/**
 * "Mark reviewed & next" — the primary action at the end of a step (SPEC §6.1). Says where it goes next; once the
 * shown platform is reviewed it offers that next place without marking anything.
 */
export function ReviewFooter({
  reviewed,
  readOnly,
  next,
  onReviewNext,
  onFollow,
  onToggleReviewed,
  end,
}: {
  reviewed: boolean;
  readOnly: boolean;
  /** Null = this is the end (last screen, nothing left on this screen). */
  next: ReviewNextLabel;
  onReviewNext: () => void;
  /** Goes to `next` without marking. */
  onFollow: () => void;
  onToggleReviewed: () => void;
  /** Last screen, shown platform reviewed: what to do next. */
  end: { kind: "unreviewed"; text: string; onClick: () => void } | { kind: "other"; text: string; onClick: () => void } | { kind: "dashboard"; onClick: () => void };
}) {
  if (readOnly) {
    return (
      <Button variant="outline" className="w-full" onClick={onFollow} disabled={!next}>
        Next screen <ArrowRightIcon />
      </Button>
    );
  }
  const hint = next ? (
    <p className="text-muted-foreground mt-1.5 truncate text-center text-xs" data-testid="review-next-hint">
      Next: {next.text}
    </p>
  ) : null;
  if (!reviewed) {
    return (
      <div data-tour="review-next">
        {next ? (
          <Button className="w-full" onClick={onReviewNext}>
            <CheckIcon /> Mark reviewed &amp; next
          </Button>
        ) : (
          <Button className="w-full" onClick={onToggleReviewed}>
            <CheckIcon /> Mark reviewed
          </Button>
        )}
        {hint}
      </div>
    );
  }
  if (next) {
    return (
      <div data-tour="review-next">
        <Button variant="outline" className="w-full" onClick={onFollow}>
          {next.kind === "platform" ? `Check ${next.text}` : "Next screen"} <ArrowRightIcon />
        </Button>
        {next.kind === "screen" ? hint : null}
      </div>
    );
  }
  // Last screen, reviewed: say what to do next (SPEC §11).
  return (
    <div data-tour="review-next">
      <Button variant="outline" className="w-full" onClick={end.onClick}>
        {end.kind === "dashboard" ? "Every screen reviewed — open the dashboard" : end.text} <ArrowRightIcon />
      </Button>
    </div>
  );
}
