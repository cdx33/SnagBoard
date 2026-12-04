"use client";

import { useState } from "react";
import { useShortcuts } from "@/hooks/use-shortcuts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const STEP_SHORTCUTS: readonly { keys: string[]; label: string }[] = [
  { keys: ["←", "→"], label: "Previous / next screen (in re-check: only screens still to re-check)" },
  { keys: ["R"], label: "Mark reviewed / not reviewed (on the shown platform)" },
  { keys: ["P"], label: "Switch platform (iOS / Android)" },
  { keys: ["M"], label: "Open the map (type to search, Enter jumps to the first match)" },
  { keys: ["C"], label: "Comment tool (click = pin, drag = box)" },
  { keys: ["H"], label: "Hand tool (drag to pan)" },
  { keys: ["Space"], label: "Hold and drag to pan" },
  { keys: ["+", "−"], label: "Zoom in / out (= also zooms in)" },
  { keys: ["0"], label: "Fit width" },
  { keys: ["Ctrl/⌘", "scroll"], label: "Zoom at the cursor" },
  { keys: ["O"], label: "Overlay build on design" },
  { keys: ["S"], label: "Specs overlay" },
  { keys: ["Ctrl/⌘", "V"], label: "Paste a build shot" },
  { keys: ["Ctrl/⌘", "Enter"], label: "Save a comment, an edit or a reply" },
  { keys: ["Esc"], label: "Cancel a comment, close a thread, the map or a dialog" },
  { keys: ["←", "→"], label: "In a filter (All · Open · Mine…): choose the option" },
  { keys: ["?"], label: "This list" },
];

/** `?` shortcut sheet (SPEC §11). */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>On a screen. Shortcuts don&apos;t fire while you type in a field.</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 text-sm">
          {STEP_SHORTCUTS.map((s) => (
            <div key={s.label} className="contents">
              <dt className="flex gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="rounded border bg-neutral-50 px-1.5 py-0.5 font-sans text-xs">
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd className="text-muted-foreground">{s.label}</dd>
            </div>
          ))}
        </dl>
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
