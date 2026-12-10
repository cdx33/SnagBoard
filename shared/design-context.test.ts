import { describe, expect, it } from "vitest";
import {
  designNotesBlock,
  sharedComponentNotes,
  sharedNotesSection,
  sharedNotesUsed,
  splitShared,
  type DesignContext,
  type DesignContextItem,
} from "./design-context";

const comp = (text: string, nodeName: string | null = "Grid cell"): DesignContextItem => ({ source: "component", text, nodeId: `n-${text}`, nodeName });
const ctx = (...items: DesignContextItem[]): DesignContext => ({ section: null, heading: "plp", items });

describe("shared component notes (B15)", () => {
  const screens = [
    { key: "a", designContext: ctx({ source: "note", text: "Only on a", nodeId: null }, comp("Grid cell text"), comp("Badge text", "Badge")) },
    { key: "b", designContext: ctx(comp("Grid cell text", "Other name"), comp("Unique text", "Hero")) },
    { key: "c", designContext: ctx(comp("Badge text", "Badge"), comp("Grid cell text")) },
    { key: "d", designContext: null },
  ];
  const shared = sharedComponentNotes(screens);

  it("lists component texts on 2+ screens once, S1 … in screen order, keeping the first name", () => {
    expect(shared).toEqual([
      { id: "S1", componentName: "Grid cell", text: "Grid cell text", nodeId: "n-Grid cell text", screenKeys: ["a", "b", "c"] },
      { id: "S2", componentName: "Badge", text: "Badge text", nodeId: "n-Badge text", screenKeys: ["a", "c"] },
    ]);
  });

  it("splits a screen into own notes and references", () => {
    const { own, refs } = splitShared(screens[1]!.designContext, shared);
    expect(own?.items.map((i) => i.text)).toEqual(["Unique text"]);
    expect(refs.map((r) => r.id)).toEqual(["S1"]);
    expect(splitShared(null, shared)).toEqual({ own: null, refs: [] });
  });

  it("renders own notes plus a reference line, and the section once", () => {
    expect(designNotesBlock(screens[0]!.designContext, { shared })).toEqual([
      "- **Design notes:**",
      "  - Note: Only on a",
      "  - Shared component notes: S1 (Grid cell), S2 (Badge)",
    ]);
    expect(designNotesBlock(screens[2]!.designContext, { shared, place: true })).toEqual([
      "- **Design notes:**",
      "  - Heading: plp",
      "  - Shared component notes: S1 (Grid cell), S2 (Badge)",
    ]);
    const used = sharedNotesUsed(shared, ["b"]);
    expect(sharedNotesSection(used)).toEqual(["## Shared component notes", "", "- **S1** · Grid cell · 3 screens: Grid cell text", ""]);
    expect(sharedNotesSection([])).toEqual([]);
  });
});
