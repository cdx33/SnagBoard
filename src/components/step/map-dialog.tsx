"use client";

import { cn } from "cn";
import { CameraIcon, SearchIcon, StickyNoteIcon } from "lucide-react";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import useSWR, { preload } from "swr";
import { Segmented } from "@/components/app/segmented";
import { MARKER_FILL } from "@/components/issues/issue-styles";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { getJson } from "@/lib/api-client";
import { plural } from "@/lib/format";
import type { MapPayload, MapScreen } from "@/lib/stats-types";
import {
  MAP_COLUMN_PX,
  MAP_FILTER_LABEL,
  MAP_FILTERS,
  MAP_SHOT_FILTER_LABEL,
  MAP_SHOT_FILTERS,
  type MapFilter,
  type MapShotFilter,
  type MapSize,
  visibleScreens,
} from "@/lib/step/map";
import { screenStatusOn } from "@/lib/step/screen-status";
import { EmptyState } from "@/components/app/empty-state";
import { ScreenStatusBadge } from "./screen-status-badge";

const mapKey = (slug: string, platform: Platform) => `/api/p/${slug}/map?platform=${platform}`;
const fetchMap = (url: string) => getJson<MapPayload>(url);

/** Warm the SWR cache so the map opens at once (called when the step is idle). */
export function preloadMap(slug: string, platform: Platform): void {
  void preload(mapKey(slug, platform), fetchMap).catch(() => undefined);
}

/**
 * Map modal (SPEC §7): every screen as a thumbnail card in category columns, with badges, up to 3
 * issue lines, search, filters and a size slider. One compact API call; thumbnails load lazily.
 */
export function MapDialog({
  open,
  onOpenChange,
  slug,
  currentKey,
  platform,
  size,
  onSize,
  onGo,
  onOpenIssue,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  currentKey: string;
  /** The shown platform: open counts and filters follow it (SPEC §7). */
  platform: Platform;
  size: MapSize;
  onSize: (size: MapSize) => void;
  onGo: (key: string) => void;
  onOpenIssue: (screenKey: string, number: number) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby="map-description"
        className="flex h-[90dvh] w-[96vw] max-w-[96vw] flex-col gap-3 sm:max-w-[96vw]"
        onOpenAutoFocus={(e) => {
          // The search box takes focus (SPEC §7), not the close button.
          e.preventDefault();
          document.getElementById("map-search")?.focus();
        }}
      >
        <MapBody slug={slug} currentKey={currentKey} platform={platform} size={size} onSize={onSize} onGo={onGo} onOpenIssue={onOpenIssue} />
      </DialogContent>
    </Dialog>
  );
}

function MapBody({
  slug,
  currentKey,
  platform,
  size,
  onSize,
  onGo,
  onOpenIssue,
}: {
  slug: string;
  currentKey: string;
  platform: Platform;
  size: MapSize;
  onSize: (size: MapSize) => void;
  onGo: (key: string) => void;
  onOpenIssue: (screenKey: string, number: number) => void;
}) {
  const { data, error, mutate } = useSWR(mapKey(slug, platform), fetchMap, { revalidateOnFocus: false });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MapFilter>("all");
  const [shot, setShot] = useState<MapShotFilter>("any");
  const scroller = useRef<HTMLDivElement>(null);

  // Typing stays responsive with 150 cards: filtering follows the input at low priority.
  const deferredQuery = useDeferredValue(query);
  const shown = useMemo(() => (data ? visibleScreens(data.screens, filter, shot, deferredQuery, platform) : []), [data, filter, shot, deferredQuery, platform]);
  const byCategory = useMemo(() => {
    const m = new Map<string, MapScreen[]>();
    for (const s of shown) m.set(s.cat, [...(m.get(s.cat) ?? []), s]);
    return m;
  }, [shown]);
  const firstMatch = deferredQuery.trim() ? shown[0] : undefined;
  // Stable callbacks so the memoised cards don't re-render on every keystroke.
  const handlers = useRef({ onGo, onOpenIssue });
  useEffect(() => {
    handlers.current = { onGo, onOpenIssue };
  });
  const go = useCallback((key: string) => handlers.current.onGo(key), []);
  const openIssue = useCallback((key: string, n: number) => handlers.current.onOpenIssue(key, n), []);
  const reviewed = data?.screens.filter((s) => s.reviewed[platform]).length ?? 0;
  const multi = (data?.platforms.length ?? 1) > 1;

  // Bring the current screen into view once the cards are there.
  const centered = useRef(false);
  useEffect(() => {
    if (!data || centered.current) return;
    centered.current = true;
    requestAnimationFrame(() =>
      scroller.current?.querySelector("[aria-current='page']")?.scrollIntoView({ block: "center", inline: "center" }),
    );
  }, [data]);

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !data || !query.trim()) return;
    const match = visibleScreens(data.screens, filter, shot, query, platform)[0];
    if (!match) return;
    e.preventDefault();
    onGo(match.key);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pr-8">
        <DialogTitle className="text-base font-semibold">Map</DialogTitle>
        <DialogDescription id="map-description" className="text-muted-foreground text-sm">
          {data ? `${reviewed} / ${data.screens.length} screens reviewed${multi ? ` on ${PLATFORM_LABEL[platform]}` : ""}. ` : ""}Click a screen to go there.
        </DialogDescription>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-64 max-w-full">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" aria-hidden />
          <Input
            id="map-search"
            type="search"
            aria-label="Search screens"
            placeholder="Search name, state or element"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onSearchKey}
            className="pl-7"
          />
        </div>
        <Segmented
          label="Screen status"
          value={filter}
          onChange={setFilter}
          options={MAP_FILTERS.map((f) => ({ value: f, label: MAP_FILTER_LABEL[f] }))}
        />
        <Segmented
          label="Screenshot"
          value={shot}
          onChange={setShot}
          options={MAP_SHOT_FILTERS.map((f) => ({ value: f, label: f === "any" ? "Any screenshot" : MAP_SHOT_FILTER_LABEL[f] }))}
        />
        <Segmented
          label="Thumbnail size"
          className="ml-auto"
          value={size}
          onChange={onSize}
          options={[
            { value: "s", label: "S" },
            { value: "m", label: "M" },
            { value: "l", label: "L" },
          ]}
        />
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-auto rounded-lg border bg-neutral-50 p-3">
        {error && !data ? (
          <div role="alert" className="flex flex-col items-start gap-2 p-4 text-sm">
            Couldn&apos;t load the map.
            <Button variant="outline" size="sm" onClick={() => void mutate()}>
              Try again
            </Button>
          </div>
        ) : !data ? (
          <p className="text-muted-foreground p-4 text-sm" role="status">
            Loading the map…
          </p>
        ) : shown.length === 0 ? (
          <EmptyState
            icon={SearchIcon}
            text="No screens match. Clear the search and filters to see them all."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                  setShot("any");
                }}
              >
                Clear search and filters
              </Button>
            }
          />
        ) : (
          <div className="flex min-w-min items-start gap-4">
            {data.categories.map((c) => {
              const cards = byCategory.get(c.key);
              if (!cards) return null;
              return (
                <section key={c.key} aria-label={c.name} className="flex shrink-0 flex-col gap-2" style={{ width: MAP_COLUMN_PX[size] }}>
                  <h3 className="px-0.5">
                    <span className="block truncate text-xs font-semibold" title={c.name}>
                      {c.name}
                    </span>
                    <span className="text-muted-foreground block text-[11px]">
                      {plural(c.screens, "screen")}
                      {c.open > 0 ? ` · ${c.open} open` : ""}
                    </span>
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {cards.map((s) => (
                      <li key={s.key} className="[contain-intrinsic-size:auto_280px] [content-visibility:auto]">
                        <ScreenCard
                          screen={s}
                          current={s.key === currentKey}
                          firstMatch={s.key === firstMatch?.key}
                          platforms={data.platforms}
                          onGo={go}
                          onOpenIssue={openIssue}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

const ScreenCard = memo(function ScreenCard({
  screen: s,
  current,
  firstMatch,
  platforms,
  onGo,
  onOpenIssue,
}: {
  screen: MapScreen;
  current: boolean;
  firstMatch: boolean;
  platforms: readonly Platform[];
  onGo: (key: string) => void;
  onOpenIssue: (screenKey: string, number: number) => void;
}) {
  return (
    <div
      data-testid="map-card"
      data-screen-key={s.key}
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border bg-white shadow-xs",
        current && "border-indigo-600 ring-2 ring-indigo-600/30",
        firstMatch && !current && "border-indigo-300 ring-2 ring-indigo-300/50",
      )}
    >
      <button
        type="button"
        aria-current={current ? "page" : undefined}
        aria-label={`${s.name}${s.state ? ` (${s.state})` : ""}`}
        onClick={() => onGo(s.key)}
        className="flex flex-col text-left outline-none hover:bg-neutral-50 focus-visible:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
      >
        <div className="relative aspect-[3/5] w-full overflow-hidden bg-neutral-100">
          {/* Thumbs are cropped to the top for long screens; loaded lazily (SPEC §7). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.thumb} alt="" crossOrigin="anonymous" width={s.tw} height={s.th} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover object-top" />
        </div>
        <div className="flex flex-col gap-1 px-2 pt-1.5 pb-1">
          <span className="line-clamp-2 text-xs leading-tight font-medium" title={s.name}>
            {s.name}
          </span>
          {s.state ? (
            <span className="text-muted-foreground truncate text-[11px]" title={s.state}>
              {s.state}
            </span>
          ) : null}
          <span className="flex flex-col gap-0.5">
            {platforms.map((p) => (
              <ScreenStatusBadge
                key={p}
                status={screenStatusOn(s, p)}
                open={s.counts[p]?.open}
                tag={platforms.length > 1 ? PLATFORM_LABEL[p] : null}
              />
            ))}
          </span>
          <span className="flex flex-wrap items-center gap-1">
            {s.open > 0 && s.sev ? (
              <span
                title={`${s.open} open, worst ${s.sev}`}
                aria-label={`${s.open} open issues, worst ${s.sev}`}
                className={cn("rounded-full border px-1.5 text-[11px] leading-4 font-semibold tabular-nums", MARKER_FILL[s.sev])}
              >
                {s.open}
              </span>
            ) : null}
            {s.suggested > 0 ? (
              <span className={cn("rounded-full border px-1.5 text-[11px] leading-4 font-medium", MARKER_FILL.suggested)}>{s.suggested} suggested</span>
            ) : null}
            {s.notes > 0 ? (
              <span title={plural(s.notes, "design note")} className="flex items-center gap-0.5 text-[11px] text-amber-800" data-testid="map-notes">
                <StickyNoteIcon className="size-3.5" aria-hidden />
                <span className="sr-only">Design notes:</span>
                {s.notes}
              </span>
            ) : null}
            {platforms.map((p) => {
              const tag = platforms.length > 1 ? PLATFORM_LABEL[p] : null;
              if (!s.shot[p]) return null;
              return (
                <span key={p} title={`${tag ? `${tag}: ` : ""}has a build shot`} className="text-muted-foreground flex items-center gap-0.5 text-[11px]">
                  <CameraIcon className="size-3.5" aria-label={tag ? `Has a ${tag} build shot` : "Has a build shot"} />
                  {tag}
                </span>
              );
            })}
          </span>
        </div>
      </button>
      {s.lines.length > 0 ? (
        <ul className="flex flex-col gap-0.5 border-t px-1 py-1">
          {s.lines.map((l) => (
            <li key={l.n}>
              <button
                type="button"
                title={`#${l.n} ${l.e} — ${l.b}`}
                onClick={() => onOpenIssue(s.key, l.n)}
                className="block w-full truncate rounded px-1 py-0.5 text-left text-[11px] outline-none hover:bg-indigo-50 focus-visible:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
              >
                <span className="font-semibold tabular-nums">#{l.n}</span> {l.e} <span className="text-muted-foreground">— {l.b}</span>
              </button>
            </li>
          ))}
          {s.more > 0 ? (
            <li>
              <button
                type="button"
                onClick={() => onGo(s.key)}
                className="text-muted-foreground block w-full rounded px-1 py-0.5 text-left text-[11px] outline-none hover:bg-neutral-100 focus-visible:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
              >
                +{s.more} more
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
});
