"use client";

import type { Manifest } from "@shared/package-schema";
import { cn } from "cn";
import type { GlobalChoice } from "@/lib/import/plan";
import { plural } from "@/lib/format";
import { PairGrid } from "./pair-grid";
import { useLightboxSet } from "@/components/images/lightbox";
import type { LightboxItem } from "@/components/images/types";
import { copiesItem, useWizardImages } from "./wizard-images";
import { FateTile } from "./pair-parts";

const OPTIONS: { value: GlobalChoice; label: string; hint: string }[] = [
  { value: "full", label: "Full length only", hint: "Recommended — no double work." },
  { value: "phone", label: "Phone view only", hint: "" },
  { value: "both", label: "Both", hint: "Keep both, linked as a pair." },
];

function counts(value: GlobalChoice, n: number): string {
  if (value === "full") return `Imports ${plural(n, "full-length screen")} · leaves out ${plural(n, "phone view")}`;
  if (value === "phone") return `Imports ${plural(n, "phone view")} · leaves out ${plural(n, "full-length screen")}`;
  return `Imports ${n} full-length + ${n} phone views · leaves out nothing`;
}

export function StepPhoneFull({
  manifest,
  thumbs,
  value,
  onChange,
}: {
  manifest: Manifest;
  thumbs: Record<string, string>;
  value: GlobalChoice;
  onChange: (v: GlobalChoice) => void;
}) {
  const pairs = manifest.variantGroups.length;
  const byKey = new Map(manifest.screens.map((s) => [s.key, s]));
  const images = useWizardImages();
  const lightbox = useLightboxSet();
  const openCopies = (key: string) => {
    const items = manifest.duplicateGroups.map((g) => copiesItem(images, manifest, g)).filter((i): i is LightboxItem => i !== null);
    lightbox.show(items, Math.max(0, items.findIndex((i) => i.id === key)));
  };
  return (
    <div className="flex flex-col gap-4">
      <p>
        We found {plural(pairs, "screen")} that exist twice: as a phone view and as a full-length view. Which do you
        want to review?
      </p>

      <PairGrid manifest={manifest} thumbs={thumbs} choice={value} />

      {manifest.duplicateGroups.length > 0 ? (
        <section aria-label="Identical copies" className="flex flex-col gap-2 rounded-xl border border-dashed bg-white p-3">
          <h2 className="text-sm font-medium">Identical copies — first one kept</h2>
          <ul className="flex flex-wrap gap-4">
            {manifest.duplicateGroups.map((g) => {
              const ordered = g.screenKeys.map((k) => byKey.get(k)!).sort((a, b) => a.order - b.order);
              return (
                <li key={g.key} className="flex gap-2">
                  {ordered.map((s, i) => (
                    <FateTile key={s.key} screen={s} src={thumbs[s.key]} fate={i === 0 ? "kept" : "left-out"} width={56} onOpen={() => openCopies(g.key)} />
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div role="radiogroup" aria-label="Phone vs full length" className="flex flex-col gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex flex-col items-start gap-0.5 rounded-xl border bg-white p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              value === o.value ? "border-primary ring-primary ring-1" : "hover:border-neutral-300",
            )}
          >
            <span className="font-medium">
              {o.label}
              {o.hint ? <span className="text-muted-foreground text-sm font-normal"> — {o.hint}</span> : null}
            </span>
            <span className="text-muted-foreground text-sm">{counts(o.value, pairs)}</span>
          </button>
        ))}
      </div>
      <p className="text-muted-foreground text-sm">You can change this for each pair in the next step.</p>
      {lightbox.element}
    </div>
  );
}
