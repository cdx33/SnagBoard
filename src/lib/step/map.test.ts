import { describe, expect, it } from "vitest";
import type { MapScreen } from "@/lib/stats-types";
import { matchesMapQuery, visibleScreens } from "./map";

const screen = (key: string, over: Partial<MapScreen>): MapScreen => ({
  key,
  name: key,
  state: null,
  cat: "c",
  thumb: "",
  tw: 1,
  th: 1,
  reviewed: { ios: false, android: false },
  shot: { ios: false, android: false },
  counts: {},
  open: 0,
  sev: null,
  suggested: 0,
  lines: [],
  more: 0,
  els: [],
  notes: 0,
  ...over,
});

const list = [
  screen("a", { name: "SPLASH SCREEN", reviewed: { ios: true, android: false } }),
  screen("b", {
    name: "PDP - DEFAULT",
    state: "Default",
    open: 2,
    counts: { ios: { open: 2, resolved: 0 } },
    sev: "P2",
    els: ["Price", "Add to bag"],
    shot: { ios: true, android: false },
  }),
  screen("c", {
    name: "CART",
    reviewed: { ios: true, android: true },
    counts: { ios: { open: 0, resolved: 1 }, android: { open: 0, resolved: 0 } },
    shot: { ios: true, android: true },
  }),
];

describe("map filters", () => {
  type Shot = Parameters<typeof visibleScreens>[2];
  const keys = (filter: Parameters<typeof visibleScreens>[1], q = "", p: "ios" | "android" = "ios", shot: Shot = "any") =>
    visibleScreens(list, filter, shot, q, p).map((s) => s.key);

  it("filters by screen status (open issues win over not reviewed)", () => {
    expect(keys("all")).toEqual(["a", "b", "c"]);
    expect(keys("not_reviewed")).toEqual([]);
    expect(keys("open")).toEqual(["b"]);
    expect(keys("reviewed")).toEqual(["a"]);
    expect(keys("fixed")).toEqual(["c"]);
  });

  it("filters by screenshot, alone and combined with status", () => {
    expect(keys("all", "", "ios", "shot")).toEqual(["b", "c"]);
    expect(keys("all", "", "ios", "no_shot")).toEqual(["a"]);
    expect(keys("reviewed", "", "ios", "shot")).toEqual([]);
  });

  it("uses the shown platform", () => {
    expect(keys("not_reviewed", "", "android")).toEqual(["a", "b"]);
    expect(keys("reviewed", "", "android")).toEqual(["c"]);
    expect(keys("all", "", "android", "shot")).toEqual(["c"]);
    expect(keys("all", "", "android", "no_shot")).toEqual(["a", "b"]);
  });

  it("searches name, state and element names, ignoring case", () => {
    expect(keys("all", "cart")).toEqual(["c"]);
    expect(keys("all", "DEFAULT")).toEqual(["b"]);
    expect(keys("all", "price")).toEqual(["b"]);
    expect(keys("all", "nope")).toEqual([]);
  });

  it("needs every word to match, and combines with the filter", () => {
    expect(matchesMapQuery(list[1]!, "pdp price")).toBe(true);
    expect(matchesMapQuery(list[1]!, "pdp cart")).toBe(false);
    expect(keys("open", "cart")).toEqual([]);
  });
});
