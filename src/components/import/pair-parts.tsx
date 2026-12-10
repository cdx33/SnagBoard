"use client";

import type { Manifest, ManifestScreen, VariantGroup } from "@shared/package-schema";
import { cn } from "cn";
import { CheckIcon } from "lucide-react";
import type { PairChoice } from "@/lib/import/plan";
import { ScreenThumb } from "./screen-thumb";

export type Fate = "kept" | "left-out";

/** Which side of a pair is imported for a choice ("Not the same screen" keeps both as normal screens). */
export function pairFates(choice: PairChoice): { phone: Fate; full: Fate } {
  return { phone: choice === "full" ? "left-out" : "kept", full: choice === "phone" ? "left-out" : "kept" };
}

export function categoryName(manifest: Manifest, screen: ManifestScreen): string {
  return manifest.categories.find((c) => c.key === screen.categoryKey)?.name ?? "";
}

export function FateBadge({ fate }: { fate: Fate }) {
  return fate === "kept" ? (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
      <CheckIcon className="size-3" aria-hidden /> Kept
    </span>
  ) : (
    <span className="bg-muted text-muted-foreground inline-flex items-center rounded-full px-1.5 py-0.5 text-[11px] font-medium">Left out</span>
  );
}

/** Thumbnail with its name; left-out screens are dimmed. */
export function FateTile({
  screen,
  src,
  fate,
  kind,
  width = 80,
  onOpen,
}: {
  screen: ManifestScreen;
  src: string | undefined;
  fate: Fate;
  kind?: string;
  width?: number;
  /** Enlarge (Lightbox). */
  onOpen?: () => void;
}) {
  const thumb = <ScreenThumb src={src} alt={screen.displayName} width={width} className={cn(fate === "left-out" && "opacity-40 grayscale")} />;
  return (
    <figure className="flex min-w-0 flex-col gap-1" data-fate={fate} style={{ width }}>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`Enlarge ${kind ? `${kind.toLowerCase()} ` : ""}${screen.displayName}`}
          className="rounded-md outline-none hover:ring-2 hover:ring-indigo-300 focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          {thumb}
        </button>
      ) : (
        thumb
      )}
      <figcaption className="flex min-w-0 flex-col gap-0.5 text-xs">
        <span className={cn("truncate", fate === "left-out" && "text-muted-foreground")} title={screen.displayName}>
          {kind ? <span className="text-muted-foreground">{kind} · </span> : null}
          {screen.displayName}
        </span>
        <FateBadge fate={fate} />
      </figcaption>
    </figure>
  );
}

export function PairSides({
  manifest,
  thumbs,
  group,
  choice,
  width,
  onOpen,
}: {
  manifest: Manifest;
  thumbs: Record<string, string>;
  group: VariantGroup;
  choice: PairChoice;
  width?: number;
  onOpen?: () => void;
}) {
  const phone = manifest.screens.find((s) => s.key === group.phoneKey)!;
  const full = manifest.screens.find((s) => s.key === group.fullKey)!;
  const fates = pairFates(choice);
  return (
    <div className="flex gap-3">
      <FateTile screen={phone} src={thumbs[phone.key]} fate={fates.phone} kind="Phone" width={width} onOpen={onOpen} />
      <FateTile screen={full} src={thumbs[full.key]} fate={fates.full} kind="Full" width={width} onOpen={onOpen} />
    </div>
  );
}
