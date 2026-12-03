"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { postJson } from "@/lib/api-client";
import { plural } from "@/lib/format";

/** Team only: complete the first pass without reviewing every screen (SPEC §8). Asks first. */
export function FinishFirstPassButton({ slug, unreviewed }: { slug: string; unreviewed: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const finish = async () => {
    setBusy(true);
    try {
      await postJson(`/api/p/${slug}/first-pass`, {});
      setOpen(false);
      toast.success("First pass finished");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't finish the first pass. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Finish first pass now
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Finish the first pass now?</DialogTitle>
            <DialogDescription>
              {unreviewed > 0 ? `${plural(unreviewed, "screen")} not reviewed yet. ` : ""}
              The dashboard unlocks for everyone. Screens you skip stay unreviewed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void finish()} disabled={busy}>
              Finish first pass
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
