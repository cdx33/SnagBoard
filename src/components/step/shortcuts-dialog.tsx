"use client";

import { cn } from "cn";
import { CheckIcon, HelpCircleIcon } from "lucide-react";
import { MARKER_FILL } from "@/components/issues/issue-styles";
import Link from "next/link";
import { useState } from "react";
import { Hint } from "@/components/app/hint";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useShortcuts } from "@/hooks/use-shortcuts";
import { HELP_SECTIONS } from "./help-content";

const PIN = "flex size-5 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-semibold";

/** Pin legend (SPEC §6.1 Help): the real marker styles, each with its words. */
const PINS: { label: string; className: string; mark?: "check" }[] = [
  { label: "Open P1 — broken or wrong", className: MARKER_FILL.P1 },
  { label: "Open P2 — visibly different", className: MARKER_FILL.P2 },
  { label: "Open P3 — polish", className: MARKER_FILL.P3 },
  { label: "Fixed", className: MARKER_FILL.resolved, mark: "check" },
  { label: "Won't fix", className: MARKER_FILL.wont_fix },
  { label: "Duplicate (faded)", className: cn(MARKER_FILL.P2, "opacity-50") },
  { label: "Suggested by Claude", className: MARKER_FILL.suggested },
];

function PinLegend() {
  return (
    <section aria-label="Pins" className="flex flex-col gap-1" data-testid="pin-legend">
      <h3 className="text-muted-foreground px-1 text-[11px] font-semibold tracking-wide uppercase">Pins</h3>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-1 py-1">
        {PINS.map((p) => (
          <li key={p.label} className="flex items-center gap-2 text-xs">
            <span aria-hidden className={cn(PIN, p.className)}>
              {p.mark === "check" ? <CheckIcon className="size-3" strokeWidth={3} /> : "12"}
            </span>
            {p.label}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The "Tools & shortcuts" list (SPEC §6.1 Help): sections of icon · name · description · keys, the pin legend and the guide. */
export function HelpList({ onGuide }: { onGuide?: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      {HELP_SECTIONS.map((section) => (
        <section key={section.title} aria-label={section.title} className="flex flex-col gap-1">
          <h3 className="text-muted-foreground px-1 text-[11px] font-semibold tracking-wide uppercase">{section.title}</h3>
          <ul className="flex flex-col">
            {section.rows.map((row) => (
              <li key={`${section.title}-${row.name}`} className="flex items-start gap-2.5 rounded-md px-1 py-1.5">
                <row.icon className="mt-0.5 size-4 shrink-0 text-neutral-500" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm leading-tight font-medium">{row.name}</p>
                  <p className="text-muted-foreground text-xs leading-snug">{row.description}</p>
                </div>
                {row.keys.length > 0 ? (
                  <span className="flex shrink-0 gap-1 pt-0.5">
                    {row.keys.map((k) => (
                      <kbd key={k} className="rounded border bg-neutral-50 px-1.5 py-0.5 font-sans text-[11px] leading-none text-neutral-700">
                        {k}
                      </kbd>
                    ))}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <PinLegend />
      <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 border-t px-1 pt-2 text-xs">
        Shortcuts don&apos;t fire while you type in a field.
        <Link href="/?guide=prepare" className="font-medium text-indigo-700 underline-offset-2 hover:underline" data-testid="help-getting-started">
          Getting started guide
        </Link>
        {onGuide ? (
          <button type="button" onClick={onGuide} className="ml-auto font-medium text-indigo-700 underline-offset-2 hover:underline">
            How Snagboard works
          </button>
        ) : null}
      </p>
    </div>
  );
}

/** The step's "?" button and its "Tools & shortcuts" popover (controlled: `?` and ⋯ → Help open it too). */
export function HelpPopover({ open, onOpenChange, onGuide }: { open: boolean; onOpenChange: (open: boolean) => void; onGuide?: () => void }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Hint label="Tools & shortcuts" keys="?">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Tools & shortcuts" data-tour="help">
            <HelpCircleIcon />
          </Button>
        </PopoverTrigger>
      </Hint>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={10}
        aria-label="Tools & shortcuts"
        role="dialog"
        className="max-h-[min(70dvh,640px)] w-[26rem] overflow-y-auto p-3"
      >
        <h2 className="px-1 text-sm font-semibold">Tools &amp; shortcuts</h2>
        <HelpList onGuide={
            onGuide
              ? () => {
                  onOpenChange(false);
                  onGuide();
                }
              : undefined
          } />
      </PopoverContent>
    </Popover>
  );
}

/** The same list as a dialog, for pages without the step toolbar (dashboard, Features). */
export function ShortcutsDialog({ open, onOpenChange, onGuide }: { open: boolean; onOpenChange: (open: boolean) => void; onGuide?: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Tools &amp; shortcuts</DialogTitle>
          <DialogDescription>On a screen.</DialogDescription>
        </DialogHeader>
        <HelpList onGuide={
            onGuide
              ? () => {
                  onOpenChange(false);
                  onGuide();
                }
              : undefined
          } />
      </DialogContent>
    </Dialog>
  );
}

/** A visible `?` button + the `?` key open the sheet on pages without their own shortcuts (dashboard, Features). */
export function ShortcutsHotkey({ onGuide }: { onGuide?: () => void }) {
  const [open, setOpen] = useState(false);
  useShortcuts({ "?": () => setOpen(true) });
  return (
    <>
      <Hint label="Tools & shortcuts" keys="?">
        <Button variant="ghost" size="icon-sm" aria-label="Tools & shortcuts" onClick={() => setOpen(true)} data-testid="help-button">
          <HelpCircleIcon />
        </Button>
      </Hint>
      <ShortcutsDialog open={open} onOpenChange={setOpen} onGuide={onGuide} />
    </>
  );
}
