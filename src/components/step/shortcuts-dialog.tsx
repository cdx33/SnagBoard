"use client";

import { HelpCircleIcon } from "lucide-react";
import { useState } from "react";
import { Hint } from "@/components/app/hint";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useShortcuts } from "@/hooks/use-shortcuts";
import { HELP_SECTIONS } from "./help-content";

/** The "Tools & shortcuts" list (SPEC §6.1 Help): sections of icon · name · description · keys. */
export function HelpList() {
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
      <p className="text-muted-foreground border-t px-1 pt-2 text-xs">Shortcuts don&apos;t fire while you type in a field.</p>
    </div>
  );
}

/** The step's "?" button and its "Tools & shortcuts" popover (controlled: `?` and ⋯ → Help open it too). */
export function HelpPopover({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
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
        <HelpList />
      </PopoverContent>
    </Popover>
  );
}

/** The same list as a dialog, for pages without the step toolbar (dashboard). */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Tools &amp; shortcuts</DialogTitle>
          <DialogDescription>On a screen.</DialogDescription>
        </DialogHeader>
        <HelpList />
      </DialogContent>
    </Dialog>
  );
}

/** `?` opens the sheet on pages without their own shortcuts (dashboard). */
export function ShortcutsHotkey() {
  const [open, setOpen] = useState(false);
  useShortcuts({ "?": () => setOpen(true) });
  return <ShortcutsDialog open={open} onOpenChange={setOpen} />;
}
