"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { postJson } from "@/lib/api-client";

/** Team only: starts the next round after a confirm that says what happens next (SPEC §5). */
export function StartRoundButton({ slug, round, openCount }: { slug: string; round: number; openCount: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Start new round
      </Button>
      <StartRoundDialog open={open} onOpenChange={setOpen} slug={slug} round={round} openCount={openCount} />
    </>
  );
}

/** The confirm itself; the journey's "Start new round" opens it too. `openCount` unknown (step view) = generic text. */
export function StartRoundDialog({
  open,
  onOpenChange: setOpen,
  slug,
  round,
  openCount,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  round: number;
  openCount?: number;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      await postJson(`/api/p/${slug}/rounds`, { fromRound: round });
      setOpen(false);
      toast.success(`Round ${round + 1} started`);
    } catch (err) {
      // 409: someone else started it first — the refresh shows the new round.
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't start the round. Try again.");
    } finally {
      setBusy(false);
      router.refresh();
      onDone?.();
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Start round {round + 1}?</DialogTitle>
          <DialogDescription>
            Do this when a new build is ready. Upload new build shots for the screens, then re-check the{" "}
            {openCount === undefined ? "open issues" : `${openCount} open ${openCount === 1 ? "issue" : "issues"}`} from round {round}: each
            is either still there or fixed.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void start()} disabled={busy}>
            Start round {round + 1}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
