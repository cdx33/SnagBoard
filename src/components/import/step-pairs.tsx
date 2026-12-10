"use client";

import type { Manifest } from "@shared/package-schema";
import { Segmented, type SegmentedOption } from "@/components/app/segmented";
import type { DuplicateChoice, ImportChoices, PairChoice } from "@/lib/import/plan";
import { useLightboxSet } from "@/components/images/lightbox";
import type { LightboxItem } from "@/components/images/types";
import { categoryName, FateTile, PairSides } from "./pair-parts";
import { copiesItem, pairItem, useWizardImages } from "./wizard-images";

const PAIR_OPTIONS: SegmentedOption<PairChoice>[] = [
  { value: "full", label: "Full" },
  { value: "phone", label: "Phone" },
  { value: "both", label: "Both" },
  { value: "separate", label: "Not the same screen" },
];

const DUPLICATE_OPTIONS: SegmentedOption<DuplicateChoice>[] = [
  { value: "keepFirst", label: "Keep first" },
  { value: "keepAll", label: "Keep all" },
];

export function StepPairs({
  manifest,
  thumbs,
  choices,
  onChange,
}: {
  manifest: Manifest;
  thumbs: Record<string, string>;
  choices: ImportChoices;
  onChange: (c: ImportChoices) => void;
}) {
  const byKey = new Map(manifest.screens.map((s) => [s.key, s]));
  const images = useWizardImages();
  const lightbox = useLightboxSet();
  const openPair = (key: string) => {
    const items = manifest.variantGroups.map((g) => pairItem(images, manifest, g)).filter((i): i is LightboxItem => i !== null);
    lightbox.show(items, Math.max(0, items.findIndex((i) => i.id === key)));
  };
  const openCopies = (key: string) => {
    const items = manifest.duplicateGroups.map((g) => copiesItem(images, manifest, g)).filter((i): i is LightboxItem => i !== null);
    lightbox.show(items, Math.max(0, items.findIndex((i) => i.id === key)));
  };

  return (
    <div className="flex flex-col gap-8">
      {manifest.variantGroups.length > 0 ? (
        <section aria-labelledby="pairs-heading" className="flex flex-col gap-3">
          <h2 id="pairs-heading" className="font-medium">
            Phone and full-length pairs
          </h2>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {manifest.variantGroups.map((g) => {
              const full = byKey.get(g.fullKey)!;
              return (
                <li key={g.key} className="flex flex-col gap-3 rounded-xl border bg-white p-4" aria-label={`Pair ${full.displayName}`}>
                  <div className="flex items-start gap-4">
                    <PairSides manifest={manifest} thumbs={thumbs} group={g} choice={choices.pairs[g.key] ?? "full"} width={96} onOpen={() => openPair(g.key)} />
                    <p className="text-muted-foreground ml-auto text-xs">
                      {categoryName(manifest, full)} · {Math.round(g.similarity * 100)}% similar
                    </p>
                  </div>
                  <Segmented
                    label={`Keep for ${full.displayName}`}
                    options={PAIR_OPTIONS}
                    value={choices.pairs[g.key] ?? "full"}
                    onChange={(v) => onChange({ ...choices, pairs: { ...choices.pairs, [g.key]: v } })}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {manifest.duplicateGroups.length > 0 ? (
        <section aria-labelledby="dupes-heading" className="flex flex-col gap-3">
          <h2 id="dupes-heading" className="font-medium">
            Identical duplicates
          </h2>
          <p className="text-muted-foreground text-sm">These screens look exactly the same. Usually one is enough.</p>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {manifest.duplicateGroups.map((g) => (
              <li key={g.key} className="flex flex-col gap-3 rounded-xl border bg-white p-4" aria-label={`Duplicates ${byKey.get(g.screenKeys[0]!)?.displayName ?? g.key}`}>
                <div className="flex flex-wrap gap-4">
                  {g.screenKeys
                    .map((k) => byKey.get(k)!)
                    .sort((x, y) => x.order - y.order)
                    .map((sc, i) => (
                      <FateTile
                        key={sc.key}
                        screen={sc}
                        src={thumbs[sc.key]}
                        fate={i === 0 || (choices.duplicates[g.key] ?? "keepFirst") === "keepAll" ? "kept" : "left-out"}
                        width={96}
                        onOpen={() => openCopies(g.key)}
                      />
                    ))}
                </div>
                <Segmented
                  label="Duplicates to keep"
                  options={DUPLICATE_OPTIONS}
                  value={choices.duplicates[g.key] ?? "keepFirst"}
                  onChange={(v) => onChange({ ...choices, duplicates: { ...choices.duplicates, [g.key]: v } })}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {lightbox.element}
    </div>
  );
}
