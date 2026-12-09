import type { Platform } from "@shared/constants";
import type { MapScreen } from "@/lib/stats-types";
import { SCREEN_STATUS_LABEL, screenStatusOn, type ScreenStatus } from "./screen-status";

/** Map filters and search (SPEC §7). Pure, so they are unit-tested. */

/** Screen status filter (B13): All, or one screen status on the shown platform. */
export const MAP_FILTERS = ["all", "not_reviewed", "reviewed", "open", "fixed"] as const;
export type MapFilter = (typeof MAP_FILTERS)[number];

export const MAP_FILTER_LABEL: Record<MapFilter, string> = { all: "All", ...SCREEN_STATUS_LABEL };

/** Screenshot filter (B13): on the shown platform. */
export const MAP_SHOT_FILTERS = ["any", "shot", "no_shot"] as const;
export type MapShotFilter = (typeof MAP_SHOT_FILTERS)[number];

export const MAP_SHOT_FILTER_LABEL: Record<MapShotFilter, string> = {
  any: "Any",
  shot: "Has screenshot",
  no_shot: "Missing",
};

export const MAP_SIZES = ["s", "m", "l"] as const;
export type MapSize = (typeof MAP_SIZES)[number];

/** Column width (px) per thumbnail size. */
export const MAP_COLUMN_PX: Record<MapSize, number> = { s: 120, m: 168, l: 232 };

/** Filters use the shown platform (SPEC §7). */
export function matchesMapFilter(s: MapScreen, filter: MapFilter, shot: MapShotFilter, platform: Platform): boolean {
  if (shot === "shot" && !s.shot[platform]) return false;
  if (shot === "no_shot" && s.shot[platform]) return false;
  return filter === "all" || screenStatusOn(s, platform) === (filter satisfies ScreenStatus);
}

/** Search by name, state label or an issue's element name; every word must match somewhere. */
export function matchesMapQuery(s: MapScreen, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [s.name, s.state ?? "", ...s.els].map((h) => h.toLowerCase());
  return words.every((w) => hay.some((h) => h.includes(w)));
}

/** Screens that pass the filter and the search, in project order. */
export function visibleScreens(
  screens: readonly MapScreen[],
  filter: MapFilter,
  shot: MapShotFilter,
  query: string,
  platform: Platform,
): MapScreen[] {
  return screens.filter((s) => matchesMapFilter(s, filter, shot, platform) && matchesMapQuery(s, query));
}
