"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { COMPARE_STORES_MAX, splitStoreList, STORE_KEY_PATTERN } from "@shared/venn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { requestJson } from "@/lib/api-client";

/**
 * Team: the project's Venn store (SPEC §4, §8 Outputs, B19) — the store key for UAT that Fix with Venn proposal tasks
 * name, and the comparison stores the dialog can pick from.
 */
export function VennStoreDialog({
  projectId,
  version,
  store,
  compareStores,
  open,
  onOpenChange,
}: {
  projectId: string;
  version: number;
  store: string | null;
  compareStores: readonly string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [key, setKey] = useState(store ?? "");
  const [list, setList] = useState(compareStores.join("\n"));
  const [busy, setBusy] = useState(false);

  const keyValue = key.trim().toLowerCase();
  const keyOk = keyValue === "" || STORE_KEY_PATTERN.test(keyValue);
  const stores = [...new Set(splitStoreList(list))];
  const bad = stores.filter((s) => !STORE_KEY_PATTERN.test(s));
  const listOk = bad.length === 0 && stores.length <= COMPARE_STORES_MAX;

  const save = async () => {
    setBusy(true);
    try {
      await requestJson("PATCH", `/api/projects/${projectId}`, { version, vennStoreKey: keyValue || null, vennCompareStores: stores });
      toast.success("Venn store saved");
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
        if (o) {
          setKey(store ?? "");
          setList(compareStores.join("\n"));
        }
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-md" data-testid="venn-store-dialog">
        <DialogHeader>
          <DialogTitle>Venn store</DialogTitle>
          <DialogDescription>Fix with Venn proposal tasks tell Cursor which store to read and propose changes for. Proposals go to UAT only.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <label htmlFor="venn-store-key" className="text-sm font-medium">
            Store key for UAT
          </label>
          <Input id="venn-store-key" value={key} placeholder="e.g. sculpted-uat" onChange={(e) => setKey(e.target.value)} aria-invalid={!keyOk} />
          <p className="text-muted-foreground text-xs">{keyOk ? "Usually ends in -uat. Leave empty if you don't know it yet." : "Use lowercase letters, digits, - and _."}</p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="venn-compare" className="text-sm font-medium">
            Comparison stores (optional)
          </label>
          <Textarea id="venn-compare" rows={3} value={list} placeholder={"other-app-uat\nanother-app-uat"} onChange={(e) => setList(e.target.value)} aria-invalid={!listOk} />
          <p className="text-muted-foreground text-xs">
            {bad.length > 0
              ? `Not a store key: ${bad.join(", ")}`
              : stores.length > COMPARE_STORES_MAX
                ? `At most ${COMPARE_STORES_MAX} stores.`
                : "One per line. With Compare with other apps, Cursor checks how these stores configure the same thing first."}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!keyOk || !listOk || busy} onClick={() => void save()} data-testid="venn-store-dialog-save">
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
