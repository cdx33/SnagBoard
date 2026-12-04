"use client";

import { useState } from "react";
import { toast } from "sonner";
import { UNDO_TOAST_MS } from "@shared/constants";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { postJson, requestJson } from "@/lib/api-client";
import { plural } from "@/lib/format";
import type { StepScreen } from "@/lib/step/types";

/**
 * Team: delete a screen (SPEC §2). Confirm names the screen and its issue count; the delete is soft,
 * with an Undo toast (8 s). `onDeleted` moves on; `onRestored` comes back to it.
 */
export function DeleteScreenDialog({
  slug,
  screen,
  issueCount,
  open,
  onOpenChange,
  onDeleted,
  onRestored,
}: {
  slug: string;
  screen: StepScreen;
  issueCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: (key: string) => void;
  onRestored: (key: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const name = screen.stateLabel ? `${screen.displayName} (${screen.stateLabel})` : screen.displayName;

  const restore = async (key: string) => {
    try {
      await postJson(`/api/p/${slug}/s/${key}/restore`, {});
      toast.success(`Restored ${name}`);
      onRestored(key);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't restore it. Try again.");
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await requestJson("DELETE", `/api/p/${slug}/s/${screen.key}`);
      onOpenChange(false);
      onDeleted(screen.key);
      toast(`Deleted ${name}`, {
        duration: UNDO_TOAST_MS,
        action: { label: "Undo", onClick: () => void restore(screen.key) },
      });
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't delete the screen. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete screen “{name}”?</DialogTitle>
          <DialogDescription>
            It disappears from the steps, the map, the dashboard and exports
            {issueCount > 0 ? `, and its ${plural(issueCount, "issue")} ${issueCount === 1 ? "is" : "are"} hidden with it` : ""}. You can
            undo this right after.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => void remove()} disabled={busy}>
            Delete screen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
