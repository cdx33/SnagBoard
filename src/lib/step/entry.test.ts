import { describe, expect, it } from "vitest";
import { decideEntry } from "./entry";

const screens = [
  { key: "101-1", reviewed: true },
  { key: "101-2", reviewed: false },
  { key: "101-3", reviewed: false },
];

describe("decideEntry (SPEC §6 where a project opens)", () => {
  it("resumes a remembered screen that still exists", () => {
    expect(decideEntry({ lastKey: "101-3", screens, firstPassComplete: false })).toEqual({ kind: "screen", key: "101-3", resumed: true });
  });

  it("resumes even when the first pass is complete", () => {
    expect(decideEntry({ lastKey: "101-1", screens, firstPassComplete: true })).toEqual({ kind: "screen", key: "101-1", resumed: true });
  });

  it("ignores a remembered screen that no longer exists", () => {
    expect(decideEntry({ lastKey: "999-9", screens, firstPassComplete: false })).toEqual({ kind: "screen", key: "101-2", resumed: false });
  });

  it("opens the dashboard after the first pass", () => {
    expect(decideEntry({ lastKey: null, screens, firstPassComplete: true })).toEqual({ kind: "dashboard" });
    expect(decideEntry({ lastKey: "999-9", screens, firstPassComplete: true })).toEqual({ kind: "dashboard" });
  });

  it("opens the first screen without reviewedAt", () => {
    expect(decideEntry({ lastKey: undefined, screens, firstPassComplete: false })).toEqual({ kind: "screen", key: "101-2", resumed: false });
  });

  it("opens the first screen when every screen is reviewed but the first pass isn't recorded", () => {
    const all = screens.map((s) => ({ ...s, reviewed: true }));
    expect(decideEntry({ lastKey: null, screens: all, firstPassComplete: false })).toEqual({ kind: "screen", key: "101-1", resumed: false });
  });

  it("reports an empty project", () => {
    expect(decideEntry({ lastKey: "101-1", screens: [], firstPassComplete: false })).toEqual({ kind: "empty" });
  });
});
