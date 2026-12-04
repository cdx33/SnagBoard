"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@shared/constants";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { requestJson } from "@/lib/api-client";

/**
 * Team: which platforms the project checks (SPEC §5 Platforms setting). At least one. Turning one off keeps its
 * build shots, reviews and issue states; they come back when it is turned on again.
 */
export function PlatformsDialog({
  projectId,
  version,
  platforms,
  open,
  onOpenChange,
}: {
  projectId: string;
  version: number;
  platforms: readonly Platform[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Platform[]>([...platforms]);
  const [busy, setBusy] = useState(false);
  const changed = picked.length !== platforms.length || picked.some((p) => !platforms.includes(p));

  const save = async () => {
    setBusy(true);
    try {
      await requestJson("PATCH", `/api/projects/${projectId}`, { version, platforms: PLATFORMS.filter((p) => picked.includes(p)) });
      toast.success("Platforms saved");
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setPicked([...platforms]);
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Platforms</DialogTitle>
          <DialogDescription>
            Which builds this project checks. Turning one off hides it; its build shots, reviews and statuses are kept.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {PLATFORMS.map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={picked.includes(p)}
                disabled={picked.length === 1 && picked.includes(p)}
                onCheckedChange={(v) => setPicked((list) => (v === true ? [...list, p] : list.filter((x) => x !== p)))}
              />
              {PLATFORM_LABEL[p]}
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!changed || busy || picked.length === 0} onClick={() => void save()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
