"use client";

import { useState } from "react";
import { useShortcuts } from "@/hooks/use-shortcuts";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Shortcut = { keys: string[]; label: string };

/** The `?` sheet (SPEC §11), grouped. */
export const STEP_SHORTCUTS: readonly { title: string; items: readonly Shortcut[] }[] = [
  {
    title: "Navigation",
    items: [
      { keys: ["←", "→"], label: "Previous / next screen (in re-check: only screens still to re-check)" },
      { keys: ["R"], label: "Mark reviewed / not reviewed (on the shown platform)" },
      { keys: ["P"], label: "Switch platform (iOS / Android)" },
      { keys: ["M"], label: "Open the map (type to search, Enter jumps to the first match)" },
      { keys: ["?"], label: "This list" },
    ],
  },
  {
    title: "Canvas",
    items: [
      { keys: ["Space"], label: "Hold and drag to pan" },
      { keys: ["+", "−"], label: "Zoom in / out (= also zooms in)" },
      { keys: ["0"], label: "Fit width" },
      { keys: ["Ctrl/⌘", "scroll"], label: "Zoom at the cursor" },
      { keys: ["O"], label: "Overlay build on design" },
      { keys: ["S"], label: "Specs overlay" },
      { keys: ["Alt/⌥", "hover"], label: "Measure spacing to the neighbours and frame edges (design)" },
      { keys: ["Ctrl/⌘", "V"], label: "Paste a build shot" },
    ],
  },
  {
    title: "Tools",
    items: [
      { keys: ["C"], label: "Comment tool (click = pin, drag = box)" },
      { keys: ["H"], label: "Hand tool (drag to pan)" },
      { keys: ["I"], label: "Colour picker (click copies the hex)" },
      { keys: ["Shift", "click"], label: "Colour picker: copy the spec line" },
      { keys: ["Esc"], label: "Leave the colour picker (C does too)" },
    ],
  },
  {
    title: "Overlay Align",
    items: [
      { keys: ["←", "↑", "→", "↓"], label: "Move the build shot 1 px" },
      { keys: ["Shift", "arrow"], label: "Move it 10 px" },
      { keys: ["+", "−"], label: "Scale it by 1 %" },
      { keys: ["Esc"], label: "Done aligning (Enter too)" },
    ],
  },
  {
    title: "Issues",
    items: [
      { keys: ["1", "2", "3"], label: "Open thread: set P1 / P2 / P3" },
      { keys: ["E"], label: "Open thread: resolve, or reopen" },
      { keys: ["↑", "↓"], label: "Open thread: previous / next issue in the list" },
      { keys: ["Ctrl/⌘", "Enter"], label: "Save a comment, an edit or a reply" },
      { keys: ["Esc"], label: "Cancel a comment, close a thread, the map or a dialog" },
      { keys: ["←", "→"], label: "In a filter (All · Open · Mine…): choose the option" },
    ],
  },
];

/** `?` shortcut sheet (SPEC §11). */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>On a screen. Shortcuts don&apos;t fire while you type in a field.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {STEP_SHORTCUTS.map((group) => (
            <section key={group.title} aria-label={group.title} className="flex flex-col gap-2">
              <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{group.title}</h3>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 text-sm">
                {group.items.map((s) => (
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
            </section>
          ))}
        </div>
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
