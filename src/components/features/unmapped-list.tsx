"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { UnmappedName } from "@shared/feature-match";
import { compareFeatures, type CatalogueFeature } from "@shared/features";
import { FeatureEditDialog } from "@/components/catalogue/feature-edit-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { addCatalogueRule, ignoreComponentName } from "@/lib/features/catalogue-client";
import { plural } from "@/lib/format";
import { useLightboxSet } from "@/components/images/lightbox";
import { single, type LightboxImage } from "@/components/images/types";

export type ThumbInfo = { url: string; frameW: number; frameH: number; name: string; full: LightboxImage | null };

const SHOWN = 40;

/**
 * Unmapped components (SPEC §8.3): component names that matched no feature, with Map (adds the exact name as a rule of
 * an existing feature) · Create (new feature, prefilled) · Ignore (team-wide). Changes save at once; `onChanged` lets the
 * parent re-run detection.
 */
export function UnmappedList({
  items,
  catalogue,
  thumb,
  onChanged,
}: {
  items: readonly UnmappedName[];
  catalogue: readonly CatalogueFeature[];
  thumb: (screenKey: string) => ThumbInfo | null;
  onChanged: () => void | Promise<void>;
}) {
  const [showSmall, setShowSmall] = useState(false);
  const [all, setAll] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);
  const small = items.filter((i) => i.small).length;
  const visible = items.filter((i) => showSmall || !i.small);
  const options = catalogue.filter((f) => f.active).sort(compareFeatures);

  return (
    <section aria-label="Unmapped components" className="flex flex-col gap-2" data-testid="unmapped-list">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-medium">Unmapped components · {visible.length}</h3>
        {small > 0 ? (
          <label className="flex items-center gap-1.5 text-xs text-neutral-600">
            <Checkbox checked={showSmall} onCheckedChange={(v) => setShowSmall(v === true)} /> Show small components (icons, private parts) · {small}
          </label>
        ) : null}
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-neutral-500">Every component matches a feature or is ignored.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border bg-white">
          {(all ? visible : visible.slice(0, SHOWN)).map((u) => (
            <UnmappedRow key={u.norm} item={u} options={options} thumb={thumb(u.sample.screenKey)} onCreate={() => setCreating(u.name)} onChanged={onChanged} />
          ))}
        </ul>
      )}
      {!all && visible.length > SHOWN ? (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setAll(true)}>
          Show all {visible.length}
        </Button>
      ) : null}
      <FeatureEditDialog
        open={creating !== null}
        onOpenChange={(o) => !o && setCreating(null)}
        feature={null}
        prefill={creating ? { name: creating, matchRules: [creating] } : undefined}
        onSaved={() => {
          setCreating(null);
          void onChanged();
        }}
      />
    </section>
  );
}

function UnmappedRow({
  item,
  options,
  thumb,
  onCreate,
  onChanged,
}: {
  item: UnmappedName;
  options: readonly CatalogueFeature[];
  thumb: ThumbInfo | null;
  onCreate: () => void;
  onChanged: () => void | Promise<void>;
}) {
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (what: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await what();
      toast.success(done);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const mapTo = options.find((f) => f.id === target);
  return (
    <li className="flex flex-wrap items-center gap-3 p-2" data-testid="unmapped-row" data-name={item.name}>
      {thumb ? <BoxThumb thumb={thumb} box={item.sample.box} label={item.name} /> : <div className="h-14 w-8 rounded bg-neutral-100" />}
      <div className="flex min-w-40 flex-1 flex-col">
        <span className="text-sm font-medium break-all">{item.name}</span>
        <span className="text-xs text-neutral-500">
          {plural(item.screenKeys.length, "screen")} · {plural(item.uses, "use")}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          aria-label={`Map ${item.name} to a feature`}
          className="h-8 max-w-48 rounded-md border bg-white px-2 text-sm"
          disabled={busy}
        >
          <option value="">Map to…</option>
          {options.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" disabled={!mapTo || busy} onClick={() => mapTo && void run(() => addCatalogueRule(mapTo.id, item.name), `“${item.name}” now counts as ${mapTo.name}`)}>
          Map
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={onCreate}>
          Create
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => ignoreComponentName(item.name), `Ignoring “${item.name}” in every project`)}>
          Ignore
        </Button>
      </div>
    </li>
  );
}

/** Thumbnail of the first screen with the component's box drawn on it. */
function BoxThumb({ thumb, box, label }: { thumb: ThumbInfo; box: { x: number; y: number; w: number; h: number }; label: string }) {
  const h = 56;
  const lightbox = useLightboxSet();
  const image: LightboxImage = thumb.full ?? { src: thumb.url, width: thumb.frameW, height: thumb.frameH, label: "Design", alt: thumb.name };
  // Tall frames show their top part only (object-top), so the box is placed against that visible height.
  const vh = Math.min(thumb.frameH, thumb.frameW * 2.2);
  const w = Math.max(26, Math.round((thumb.frameW / vh) * h) || 26);
  return (
    <button
      type="button"
      aria-label={`Enlarge ${thumb.name} (${label})`}
      onClick={() => lightbox.show([{ id: label, title: label, subtitle: `On ${thumb.name}`, modes: single(image) }], 0)}
      className="relative shrink-0 overflow-hidden rounded border outline-none hover:ring-2 hover:ring-indigo-300 focus-visible:ring-2 focus-visible:ring-indigo-500"
      style={{ width: w, height: h }}
      title={label}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumb.url} alt="" className="absolute inset-0 size-full object-cover object-top" />
      <div
        className="absolute border-2 border-indigo-600 bg-indigo-500/20"
        style={{
          left: `${(box.x / thumb.frameW) * 100}%`,
          top: `${(box.y / vh) * 100}%`,
          width: `${Math.max(4, (box.w / thumb.frameW) * 100)}%`,
          height: `${Math.max(2, (box.h / vh) * 100)}%`,
        }}
      />
      {lightbox.element}
    </button>
  );
}
