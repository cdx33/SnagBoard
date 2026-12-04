import type { Platform } from "@shared/constants";
import type { MapScreen } from "@/lib/stats-types";

/** Map filters and search (SPEC §7). Pure, so they are unit-tested. */

export const MAP_FILTERS = ["all", "not_reviewed", "open", "shot", "no_shot"] as const;
export type MapFilter = (typeof MAP_FILTERS)[number];

export const MAP_FILTER_LABEL: Record<MapFilter, string> = {
  all: "All",
  not_reviewed: "Not reviewed",
  open: "With open issues",
  shot: "With build shot",
  no_shot: "Missing build shot",
};

export const MAP_SIZES = ["s", "m", "l"] as const;
export type MapSize = (typeof MAP_SIZES)[number];

/** Column width (px) per thumbnail size. */
export const MAP_COLUMN_PX: Record<MapSize, number> = { s: 120, m: 168, l: 232 };

/** Filters use the shown platform (SPEC §7); `open` is already counted for it by the API. */
export function matchesMapFilter(s: MapScreen, filter: MapFilter, platform: Platform): boolean {
  switch (filter) {
    case "all":
      return true;
    case "not_reviewed":
      return !s.reviewed[platform];
    case "open":
      return s.open > 0;
    case "shot":
      return s.shot[platform];
    case "no_shot":
      return !s.shot[platform];
  }
}

/** Search by name, state label or an issue's element name; every word must match somewhere. */
export function matchesMapQuery(s: MapScreen, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [s.name, s.state ?? "", ...s.els].map((h) => h.toLowerCase());
  return words.every((w) => hay.some((h) => h.includes(w)));
}

/** Screens that pass the filter and the search, in project order. */
export function visibleScreens(screens: readonly MapScreen[], filter: MapFilter, query: string, platform: Platform): MapScreen[] {
  return screens.filter((s) => matchesMapFilter(s, filter, platform) && matchesMapQuery(s, query));
}
