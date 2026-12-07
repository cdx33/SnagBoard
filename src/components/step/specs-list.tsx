"use client";

import { cn } from "cn";
import { CopyIcon } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import type { Annotations } from "@shared/package-schema";
import { Skeleton } from "@/components/ui/skeleton";
import { countMatches, fontKey, fontName, fontSize, letterSpacing, type SpecsSelection } from "@/lib/step/specs";
import { copyWithToast } from "./copy-toast";

/** The Inspector's element (SPEC §6.1): its font and colour rows are highlighted and scrolled into view. */
export type InspectedSpecs = { fontKey: string | null; hex: string | null } | null;

/**
 * Specs (SPEC §6.1): fonts and colours of the screen. Used as the left-margin legend (`compact`) and
 * the side panel's Specs tab. Click a row to highlight matching text on the design.
 */
export function SpecsList({
  annotations,
  loading,
  error,
  selection,
  onSelect,
  inspected = null,
  size = "compact",
}: {
  annotations: Annotations | undefined;
  loading: boolean;
  error: boolean;
  selection: SpecsSelection;
  onSelect: (sel: SpecsSelection) => void;
  inspected?: InspectedSpecs;
  size?: "compact" | "large";
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!inspected) return;
    // Only scroll the list itself (block: "nearest"), never the page.
    for (const el of root.current?.querySelectorAll<HTMLElement>("[data-inspected]") ?? []) el.scrollIntoView({ block: "nearest" });
  }, [inspected]);
  const fonts = useMemo(() => [...(annotations?.fonts ?? [])].sort((a, b) => b.uses - a.uses), [annotations]);
  const colors = useMemo(() => [...(annotations?.colors ?? [])].sort((a, b) => b.uses - a.uses), [annotations]);
  const large = size === "large";

  if (loading) {
    return (
      <div className="flex flex-col gap-2 p-3" aria-busy="true">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-6 w-full" />
      </div>
    );
  }
  if (error) return <p className="text-muted-foreground p-3 text-sm">Couldn&apos;t load the specs for this screen. Reload to try again.</p>;
  if (!annotations || (fonts.length === 0 && colors.length === 0)) {
    return <p className="text-muted-foreground p-3 text-sm">No font or colour specs for this screen.</p>;
  }

  const noMatch = selection && countMatches(annotations, selection) === 0;
  const rowClass = (active: boolean) =>
    cn(
      "flex w-full items-start gap-2 rounded-md px-2 text-left outline-none hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-ring/50",
      large ? "py-2" : "py-1.5",
      active && "bg-indigo-50 hover:bg-indigo-100",
      "data-[inspected]:ring-1 data-[inspected]:ring-sky-500",
    );

  return (
    <div ref={root} className={cn("flex flex-col gap-4", large ? "p-4" : "p-3")}>
      {noMatch ? (
        <p role="status" className="rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
          No text layer uses this — it&apos;s used on shapes or lines only.
        </p>
      ) : null}
      {fonts.length > 0 ? (
        <section aria-label="Fonts" className="flex flex-col gap-0.5">
          <h3 className="text-muted-foreground px-2 pb-1 text-xs font-medium tracking-wide uppercase">Fonts</h3>
          {fonts.map((f) => {
            const key = fontKey(f);
            const active = selection?.kind === "font" && selection.key === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                data-inspected={inspected?.fontKey === key ? "" : undefined}
                className={rowClass(active)}
                onClick={() => onSelect(active ? null : { kind: "font", key })}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("truncate font-medium", large ? "text-sm" : "text-xs")} title={fontName(f)}>
                    {fontName(f)}
                  </span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {fontSize(f)} · {letterSpacing(f)}
                  </span>
                  {f.name ? <span className="text-muted-foreground truncate text-xs" title={f.name}>{f.name}</span> : null}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums" title={`Used ${f.uses} times`}>
                  ×{f.uses}
                </span>
              </button>
            );
          })}
        </section>
      ) : null}
      {colors.length > 0 ? (
        <section aria-label="Colours" className="flex flex-col gap-0.5">
          <h3 className="text-muted-foreground px-2 pb-1 text-xs font-medium tracking-wide uppercase">Colours</h3>
          {colors.map((c) => {
            const active = selection?.kind === "color" && selection.hex === c.hex;
            return (
              <div key={c.hex} className="group flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={active}
                  data-inspected={inspected?.hex === c.hex ? "" : undefined}
                  className={rowClass(active)}
                  onClick={() => onSelect(active ? null : { kind: "color", hex: c.hex })}
                >
                  <span className={cn("shrink-0 rounded border border-black/10", large ? "size-6" : "size-4")} style={{ background: c.hex }} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn("font-mono", large ? "text-sm" : "text-xs")}>{c.hex}</span>
                    {c.name ? (
                      <span className="text-muted-foreground truncate text-xs" title={c.name}>
                        {c.name}
                      </span>
                    ) : null}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums" title={`Used ${c.uses} times`}>
                    ×{c.uses}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Copy ${c.hex}`}
                  className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 rounded p-1 outline-none focus-visible:ring-2"
                  onClick={() => void copyWithToast(c.hex, { label: c.name ? `${c.hex} (${c.name})` : c.hex, swatch: c.hex })}
                >
                  <CopyIcon className="size-3.5" />
                </button>
              </div>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}
