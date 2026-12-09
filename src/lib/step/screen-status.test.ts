import { describe, expect, it } from "vitest";
import { screenStatus, screenStatusOn, type ScreenStatus, type ScreenStatusFacts } from "./screen-status";

describe("screenStatus (SPEC §7)", () => {
  const cases: [ScreenStatusFacts, ScreenStatus][] = [
    [{ reviewed: false, open: 0, resolved: 0 }, "not_reviewed"],
    [{ reviewed: false, open: 2, resolved: 0 }, "open"],
    [{ reviewed: true, open: 1, resolved: 3 }, "open"],
    [{ reviewed: true, open: 0, resolved: 0 }, "reviewed"],
    [{ reviewed: true, open: 0, resolved: 2 }, "fixed"],
    [{ reviewed: false, open: 0, resolved: 2 }, "not_reviewed"],
  ];
  it.each(cases)("%o → %s", (facts, status) => expect(screenStatus(facts)).toBe(status));

  it("reads the shown platform's counts (missing = nothing)", () => {
    const s = { reviewed: { ios: true, android: true }, counts: { ios: { open: 0, resolved: 1 } } };
    expect(screenStatusOn(s, "ios")).toBe("fixed");
    expect(screenStatusOn(s, "android")).toBe("reviewed");
  });
});
