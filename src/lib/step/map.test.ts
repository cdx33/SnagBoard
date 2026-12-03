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
  reviewed: false,
  shot: false,
  open: 0,
  sev: null,
  suggested: 0,
  lines: [],
  more: 0,
  els: [],
  ...over,
});

const list = [
  screen("a", { name: "SPLASH SCREEN", reviewed: true }),
  screen("b", { name: "PDP - DEFAULT", state: "Default", open: 2, sev: "P2", els: ["Price", "Add to bag"], shot: true }),
  screen("c", { name: "CART", reviewed: true, shot: true }),
];

describe("map filters", () => {
  const keys = (filter: Parameters<typeof visibleScreens>[1], q = "") => visibleScreens(list, filter, q).map((s) => s.key);

  it("filters by review, open issues and build shots", () => {
    expect(keys("all")).toEqual(["a", "b", "c"]);
    expect(keys("not_reviewed")).toEqual(["b"]);
    expect(keys("open")).toEqual(["b"]);
    expect(keys("shot")).toEqual(["b", "c"]);
    expect(keys("no_shot")).toEqual(["a"]);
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
    expect(keys("not_reviewed", "cart")).toEqual([]);
  });
});
