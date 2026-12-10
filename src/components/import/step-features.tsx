"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { compareFeatures } from "@shared/features";
import { detectProject, type DetectScreenInput } from "@shared/feature-match";
import { annotationsSchema, type Annotations } from "@shared/package-schema";
import { useWizardImages } from "./wizard-images";
import { UnmappedList } from "@/components/features/unmapped-list";
import { fetchCatalogue, type CatalogueData } from "@/lib/features/catalogue-client";
import { plural } from "@/lib/format";
import type { LoadedPackage } from "./types";

const decoder = new TextDecoder();

async function readAnnotations(pkg: LoadedPackage, path: string): Promise<Annotations | null> {
  try {
    const parsed = annotationsSchema.safeParse(JSON.parse(decoder.decode(await pkg.reader.read(path))));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Import step "Features" (SPEC §10 step 6): what the catalogue finds on the chosen screens, and the unmapped
 * component names to Map / Create / Ignore. Catalogue changes save at once; the real detection runs on the server
 * after the import.
 */
export function StepFeatures({ pkg, screenKeys }: { pkg: LoadedPackage; screenKeys: readonly string[] }) {
  const images = useWizardImages();
  const [annotations, setAnnotations] = useState<Map<string, Annotations | null> | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCatalogue = useCallback(async () => {
    try {
      setCatalogue(await fetchCatalogue());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load the feature catalogue.");
    }
  }, []);

  useEffect(() => {
    let live = true;
    const byKey = new Map(pkg.manifest.screens.map((s) => [s.key, s]));
    void Promise.all(
      screenKeys.map(async (k) => [k, byKey.get(k) ? await readAnnotations(pkg, byKey.get(k)!.annotationsPath) : null] as const),
    ).then((list) => {
      if (live) setAnnotations(new Map(list));
    });
    fetchCatalogue().then(
      (c) => live && setCatalogue(c),
      (err: unknown) => live && setError(err instanceof Error ? err.message : "Couldn't load the feature catalogue."),
    );
    return () => {
      live = false;
    };
  }, [pkg, screenKeys]);

  const result = useMemo(() => {
    if (!annotations || !catalogue) return null;
    const byKey = new Map(pkg.manifest.screens.map((s) => [s.key, s]));
    const screens: DetectScreenInput[] = screenKeys.map((key) => ({
      key,
      figmaName: byKey.get(key)?.figmaName ?? "",
      annotations: annotations.get(key) ?? null,
    }));
    return detectProject(screens, catalogue.features, catalogue.ignored.map((i) => i.name));
  }, [annotations, catalogue, pkg, screenKeys]);

  const found = useMemo(() => {
    if (!result || !catalogue) return [];
    const count = new Map<string, Set<string>>();
    for (const o of result.occurrences) count.set(o.featureId, (count.get(o.featureId) ?? new Set()).add(o.screenKey));
    return catalogue.features
      .filter((f) => count.has(f.id))
      .sort(compareFeatures)
      .map((f) => ({ id: f.id, name: f.name, screens: count.get(f.id)!.size }));
  }, [result, catalogue]);

  if (error) return <p className="text-destructive text-sm">{error} You can skip this step: Re-detect works later on the Features page.</p>;
  if (!result) return <p className="text-muted-foreground text-sm">Reading the design data…</p>;

  const s = result.summary;
  const frames = new Map(pkg.manifest.screens.map((m) => [m.key, m.frame]));
  const names = new Map(pkg.manifest.screens.map((m) => [m.key, m.displayName]));
  return (
    <div className="flex flex-col gap-4" data-testid="import-features">
      <p className="text-sm" data-testid="features-detected">
        Detected {plural(s.features, "feature")} on {s.screens} of {plural(s.totalScreens, "screen")}.
        <span className="text-muted-foreground"> Map the names below so nothing is missed — or skip this step.</span>
      </p>
      {s.screensWithComponents === 0 ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          This package has no component data, so only screen names are checked. Make a new package for better detection.
        </p>
      ) : null}
      {found.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Detected features">
          {found.map((f) => (
            <li key={f.id} className="rounded-full border border-teal-300 bg-teal-50 px-2 py-0.5 text-xs text-teal-900">
              {f.name} · {f.screens}
            </li>
          ))}
        </ul>
      ) : null}
      {catalogue ? (
        <UnmappedList
          items={result.unmapped}
          catalogue={catalogue.features}
          thumb={(k) => {
            const url = pkg.thumbs[k];
            const frame = frames.get(k);
            return url && frame ? { url, frameW: frame.width, frameH: frame.height, name: names.get(k) ?? k, full: images.image(k, "Design") } : null;
          }}
          onChanged={loadCatalogue}
        />
      ) : null}
    </div>
  );
}
