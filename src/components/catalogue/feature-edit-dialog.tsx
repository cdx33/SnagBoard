"use client";

import { useState } from "react";
import { toast } from "sonner";
import { FEATURE_KINDS, FEATURE_KIND_LABEL, type CatalogueFeature, type CatalogueFields, type FeatureKind } from "@shared/features";
import { invalidRules } from "@shared/feature-match";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api-client";
import { createCatalogueFeature, updateCatalogueFeature } from "@/lib/features/catalogue-client";

const lines = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/**
 * Add or edit a catalogue feature (SPEC §8.2): name, kind, vendor, match rules and states (one per line), notes,
 * active. `prefill` seeds a new feature (e.g. Create from an unmapped component name).
 */
export function FeatureEditDialog({
  open,
  onOpenChange,
  feature,
  prefill,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Null = new feature. */
  feature: CatalogueFeature | null;
  prefill?: { name: string; matchRules: string[] };
  onSaved: (feature: CatalogueFeature) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {open ? <EditForm key={feature?.id ?? prefill?.name ?? "new"} feature={feature} prefill={prefill} onSaved={onSaved} onCancel={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function EditForm({
  feature,
  prefill,
  onSaved,
  onCancel,
}: {
  feature: CatalogueFeature | null;
  prefill?: { name: string; matchRules: string[] };
  onSaved: (feature: CatalogueFeature) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(feature?.name ?? prefill?.name ?? "");
  const [kind, setKind] = useState<FeatureKind>(feature?.kind ?? "feature");
  const [vendor, setVendor] = useState(feature?.vendor ?? "");
  const [rules, setRules] = useState((feature?.matchRules ?? prefill?.matchRules ?? []).join("\n"));
  const [states, setStates] = useState((feature?.statesToCheck ?? []).join("\n"));
  const [notes, setNotes] = useState(feature?.notes ?? "");
  const [active, setActive] = useState(feature?.active ?? true);
  const [version, setVersion] = useState(feature?.version ?? 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bad = invalidRules(lines(rules));

  const save = async () => {
    setError(null);
    if (name.trim().length < 2) return setError("Give it a name (at least 2 characters).");
    if (bad.length) return setError(`Fix this rule first: ${bad[0]}`);
    const fields: CatalogueFields = {
      name: name.trim(),
      kind,
      vendor: vendor.trim() || null,
      matchRules: lines(rules),
      statesToCheck: lines(states),
      notes: notes.trim() || null,
      active,
    };
    setSaving(true);
    try {
      const saved = feature ? await updateCatalogueFeature(feature.id, version, fields) : await createCatalogueFeature(fields);
      toast.success(feature ? `Saved ${saved.name}` : `Added ${saved.name} to the catalogue`);
      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        const latest = (err.body as { error?: { latest?: CatalogueFeature } } | null)?.error?.latest;
        if (latest) setVersion(latest.version);
      }
      setError(err instanceof Error ? err.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>{feature ? `Edit ${feature.name}` : "New feature"}</DialogTitle>
        <DialogDescription>Team-wide: every project uses the catalogue. Re-detect a project to apply rule changes.</DialogDescription>
      </DialogHeader>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Name
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus required />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Kind
          <select value={kind} onChange={(e) => setKind(e.target.value as FeatureKind)} className="h-9 rounded-md border bg-white px-2 text-sm">
            {FEATURE_KINDS.map((k) => (
              <option key={k} value={k}>
                {FEATURE_KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Vendor
          <Input value={vendor} onChange={(e) => setVendor(e.target.value)} maxLength={80} placeholder="e.g. Recharge" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Match keywords
        <Textarea value={rules} onChange={(e) => setRules(e.target.value)} rows={3} placeholder={"One per line, e.g.\ngwp\nfree gift\n/multi ?threshold/"} />
        <span className="text-xs font-normal text-neutral-500">
          Matched against Figma component, instance and frame names, ignoring case, spaces, - and _. Use /regex/ for patterns.
          Empty = the name.
        </span>
        {bad.length ? <span className="text-destructive text-xs font-normal">Not a valid pattern: {bad.join(", ")}</span> : null}
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        States to check
        <Textarea value={states} onChange={(e) => setStates(e.target.value)} rows={3} placeholder={"One per line, e.g.\nNot reached\nReached\nRedeemed"} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Notes
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
      </label>
      {feature ? (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={active} onCheckedChange={(v) => setActive(v === true)} /> Active (inactive features aren&apos;t detected or offered)
        </label>
      ) : null}
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : feature ? "Save" : "Add feature"}
        </Button>
      </DialogFooter>
    </form>
  );
}
