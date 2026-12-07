"use client";

import { useMemo, useState } from "react";
import { FEATURE_KIND_LABEL, compareFeatures } from "@shared/features";
import { FeatureEditDialog } from "@/components/catalogue/feature-edit-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { FeatureOption } from "@/lib/features/types";

/**
 * Pick a catalogue feature (Add feature on the Features page, "+ Feature" on a step). Team users can also create a
 * new catalogue feature here.
 */
export function FeaturePickerDialog({
  open,
  onOpenChange,
  title,
  description,
  options,
  canCreate,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  options: readonly FeatureOption[];
  canCreate: boolean;
  onPick: (featureId: string) => void | Promise<unknown>;
}) {
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return [...options].sort(compareFeatures).filter((o) => !needle || o.name.toLowerCase().includes(needle) || o.vendor?.toLowerCase().includes(needle));
  }, [options, q]);

  return (
    <>
      <Dialog open={open && !creating} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[80vh] flex-col sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search features" aria-label="Search features" autoFocus />
          <ul className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto">
            {list.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => {
                    void onPick(o.id);
                    onOpenChange(false);
                    setQ("");
                  }}
                  className="flex w-full items-baseline gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-neutral-100"
                >
                  <span className="font-medium">{o.name}</span>
                  <span className="text-xs text-neutral-500">
                    {FEATURE_KIND_LABEL[o.kind]}
                    {o.vendor ? ` · ${o.vendor}` : ""}
                  </span>
                </button>
              </li>
            ))}
            {list.length === 0 ? <li className="px-2 py-1.5 text-sm text-neutral-500">No feature matches.</li> : null}
          </ul>
          {canCreate ? (
            <Button variant="outline" onClick={() => setCreating(true)} className="self-start">
              Create new…
            </Button>
          ) : null}
        </DialogContent>
      </Dialog>
      <FeatureEditDialog
        open={creating}
        onOpenChange={(o) => !o && setCreating(false)}
        feature={null}
        prefill={q.trim() ? { name: q.trim(), matchRules: [] } : undefined}
        onSaved={(f) => {
          setCreating(false);
          onOpenChange(false);
          setQ("");
          void onPick(f.id);
        }}
      />
    </>
  );
}
