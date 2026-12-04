"use client";

import { ExternalLinkIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@shared/constants";
import type { Manifest } from "@shared/package-schema";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { plural } from "@/lib/format";
import { PROJECT_NAME_MAX, type PackageLookup } from "@/lib/import/schemas";

export function StepSummary({
  manifest,
  fileName,
  name,
  onNameChange,
  platforms,
  onPlatformsChange,
  lookup,
  onResumeExisting,
}: {
  manifest: Manifest;
  fileName: string;
  name: string;
  onNameChange: (name: string) => void;
  /** Platforms the project checks (SPEC §5; at least one). */
  platforms: Platform[];
  onPlatformsChange: (platforms: Platform[]) => void;
  lookup: PackageLookup | null;
  onResumeExisting: (projectId: string) => void;
}) {
  const counts = new Map<string, number>();
  for (const s of manifest.screens) counts.set(s.categoryKey, (counts.get(s.categoryKey) ?? 0) + 1);
  const categories = [...manifest.categories].sort((a, b) => a.order - b.order);

  return (
    <div className="flex flex-col gap-6">
      {lookup?.importing ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <InfoIcon className="size-4 shrink-0 text-amber-700" aria-hidden />
          <p className="min-w-0 flex-1">
            An import of this package wasn&apos;t finished: <span className="font-medium">{lookup.importing.name}</span>.
            Importing again continues it.
          </p>
          <Button size="sm" onClick={() => onResumeExisting(lookup.importing!.id)}>
            Resume import
          </Button>
        </div>
      ) : lookup?.ready ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-white p-4 text-sm">
          <InfoIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">
            This package was already imported as <span className="font-medium">{lookup.ready.name}</span>. Importing it
            again makes a separate project.
          </p>
          <Button size="sm" variant="outline" asChild>
            <Link href={`/p/${lookup.ready.slug}`}>Open it</Link>
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor="project-name">Project name</Label>
        <Input
          id="project-name"
          value={name}
          maxLength={PROJECT_NAME_MAX}
          onChange={(e) => onNameChange(e.target.value)}
          aria-invalid={name.trim() === "" ? true : undefined}
        />
        {name.trim() === "" ? <p className="text-destructive text-sm">Enter a project name.</p> : null}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Platforms</legend>
        <p className="text-muted-foreground text-sm">Which builds you check against this design. You can change it later.</p>
        <div className="flex gap-6">
          {PLATFORMS.map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={platforms.includes(p)}
                disabled={platforms.length === 1 && platforms.includes(p)}
                onCheckedChange={(v) => onPlatformsChange(v === true ? [...platforms, p] : platforms.filter((x) => x !== p))}
              />
              {PLATFORM_LABEL[p]}
            </label>
          ))}
        </div>
      </fieldset>

      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 rounded-xl border bg-white p-4 text-sm">
        <dt className="text-muted-foreground">Figma</dt>
        <dd className="min-w-0">
          <a href={manifest.source.figmaUrl} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 hover:underline">
            {manifest.source.figmaFileName} — {manifest.source.rootNodeName}
            <ExternalLinkIcon className="size-3.5" aria-hidden />
          </a>
        </dd>
        <dt className="text-muted-foreground">Package</dt>
        <dd className="truncate">{fileName}</dd>
        <dt className="text-muted-foreground">Device</dt>
        <dd>
          {manifest.device.width} × {manifest.device.viewportHeight} pt
        </dd>
        <dt className="text-muted-foreground">Screens</dt>
        <dd>
          {plural(manifest.screens.length, "screen")}
          {manifest.variantGroups.length > 0 ? ` · ${plural(manifest.variantGroups.length, "phone/full pair")}` : ""}
          {manifest.duplicateGroups.length > 0 ? ` · ${plural(manifest.duplicateGroups.length, "duplicate group")}` : ""}
        </dd>
      </dl>

      <section aria-labelledby="categories-heading" className="flex flex-col gap-2">
        <h2 id="categories-heading" className="font-medium">
          Categories
        </h2>
        <ul className="divide-y rounded-xl border bg-white text-sm">
          {categories.map((c) => (
            <li key={c.key} className="flex items-center justify-between px-4 py-2">
              <span>{c.name}</span>
              <span className="text-muted-foreground">{plural(counts.get(c.key) ?? 0, "screen")}</span>
            </li>
          ))}
        </ul>
      </section>

      {manifest.warnings.length > 0 ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <TriangleAlertIcon className="size-4 text-amber-700" aria-hidden /> Package warnings
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {manifest.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
