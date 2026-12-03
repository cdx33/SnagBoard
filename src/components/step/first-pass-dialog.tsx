"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { plural } from "@/lib/format";

/** Shown once, to the person who marks the last screen reviewed (SPEC §5, §8). */
export function FirstPassDialog({
  issueCount,
  onOpenDashboard,
  onClose,
}: {
  /** Null = closed. */
  issueCount: number | null;
  onOpenDashboard: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={issueCount !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>First pass complete — {plural(issueCount ?? 0, "issue")} found</DialogTitle>
          <DialogDescription>Every screen is reviewed. Open the dashboard?</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Stay here
          </Button>
          <Button onClick={onOpenDashboard} autoFocus>
            Open the dashboard
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
