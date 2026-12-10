import { describe, expect, it } from "vitest";
import { shortLabels, suggestStates } from "./suggest-states";

describe("From the design state hints (SPEC §8.1)", () => {
  it("short labels: label notes of at most 3 words and 30 characters, deduped", () => {
    const ctx = {
      section: null,
      heading: null,
      items: [
        { source: "label" as const, text: "Reached", nodeId: null },
        { source: "label" as const, text: "reached", nodeId: null },
        { source: "label" as const, text: "Cart with a free gift (GWP reached)", nodeId: null },
        { source: "note" as const, text: "Sale", nodeId: null },
        { source: "label" as const, text: "Not reached", nodeId: null },
      ],
    };
    expect(shortLabels(ctx)).toEqual(["Reached", "Not reached"]);
    expect(shortLabels(null)).toEqual([]);
  });
  it("suggests state labels not yet in States to check, state labels first", () => {
    const screens = [
      { stateLabel: "Default", labels: ["Reached"] },
      { stateLabel: "Out of stock", labels: ["default", "Not reached"] },
      { stateLabel: null, labels: [] },
    ];
    expect(suggestStates(["default"], screens)).toEqual(["Out of stock", "Reached", "Not reached"]);
    expect(suggestStates(["Default", "Out of stock", "Reached", "Not reached"], screens)).toEqual([]);
  });
});
