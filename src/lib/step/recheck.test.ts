import { describe, expect, it } from "vitest";
import { nextPending } from "./recheck";

const keys = ["a", "b", "c", "d", "e"];

describe("nextPending", () => {
  const pending = new Set(["b", "d"]);

  it("skips screens with nothing to re-check", () => {
    expect(nextPending(keys, pending, "a", 1)).toBe("b");
    expect(nextPending(keys, pending, "b", 1)).toBe("d");
    expect(nextPending(keys, pending, "d", -1)).toBe("b");
  });

  it("wraps around at the ends", () => {
    expect(nextPending(keys, pending, "d", 1)).toBe("b");
    expect(nextPending(keys, pending, "b", -1)).toBe("d");
  });

  it("works from a screen that is no longer pending (just re-checked)", () => {
    expect(nextPending(keys, new Set(["d"]), "b", 1)).toBe("d");
    expect(nextPending(keys, new Set(["a"]), "c", -1)).toBe("a");
  });

  it("returns null when nothing else is pending", () => {
    expect(nextPending(keys, new Set(), "a", 1)).toBeNull();
    expect(nextPending(keys, new Set(["c"]), "c", 1)).toBeNull();
    expect(nextPending([], pending, "a", 1)).toBeNull();
  });

  it("starts at the ends for an unknown current screen", () => {
    expect(nextPending(keys, pending, "zzz", 1)).toBe("b");
    expect(nextPending(keys, pending, "zzz", -1)).toBe("d");
  });
});
