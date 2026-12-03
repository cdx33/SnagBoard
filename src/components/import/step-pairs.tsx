"use client";

import type { Manifest } from "@shared/package-schema";
import { Segmented, type SegmentedOption } from "@/components/app/segmented";
import type { DuplicateChoice, ImportChoices, PairChoice } from "@/lib/import/plan";
import { ScreenThumb } from "./screen-thumb";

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

  return (
    <div className="flex flex-col gap-8">
      {manifest.variantGroups.length > 0 ? (
        <section aria-labelledby="pairs-heading" className="flex flex-col gap-3">
          <h2 id="pairs-heading" className="font-medium">
            Phone and full-length pairs
          </h2>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {manifest.variantGroups.map((g) => {
              const phone = byKey.get(g.phoneKey)!;
              const full = byKey.get(g.fullKey)!;
              return (
                <li key={g.key} className="flex flex-col gap-3 rounded-xl border bg-white p-4" aria-label={`Pair ${full.displayName}`}>
                  <div className="flex gap-4">
                    {[
                      { s: phone, kind: "Phone" },
                      { s: full, kind: "Full" },
                    ].map(({ s, kind }) => (
                      <figure key={s.key} className="flex min-w-0 flex-col gap-1">
                        <ScreenThumb src={thumbs[s.key]} alt={s.displayName} width={96} />
                        <figcaption className="text-xs">
                          <span className="text-muted-foreground">{kind}</span>
                          <span className="block truncate" title={s.displayName}>
                            {s.displayName}
                          </span>
                        </figcaption>
                      </figure>
                    ))}
                    <p className="text-muted-foreground ml-auto text-xs">{Math.round(g.similarity * 100)}% similar</p>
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
                  {g.screenKeys.map((k) => {
                    const s = byKey.get(k)!;
                    return (
                      <figure key={k} className="flex w-24 flex-col gap-1">
                        <ScreenThumb src={thumbs[k]} alt={s.displayName} width={96} />
                        <figcaption className="truncate text-xs" title={s.displayName}>
                          {s.displayName}
                        </figcaption>
                      </figure>
                    );
                  })}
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
    </div>
  );
}
