import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hashDistance, markDuplicateBodySchema, normaliseScreenName, rankDuplicateCandidates, SIMILAR_HASH_BITS, type DuplicateCandidateInput } from "@/lib/step/duplicates";
import { computeMap } from "@/server/stats";

/** B17: Mark screen as duplicate (SPEC §6.3) — candidate ranking, map collapse — and the Cursor rules file (§9.5). Pure. */

describe("normaliseScreenName", () => {
  it("drops case, accents, punctuation and trailing copy markers", () => {
    expect(normaliseScreenName("PDP – Default")).toBe("pdp default");
    expect(normaliseScreenName("PDP - DEFAULT copy")).toBe("pdp default");
    expect(normaliseScreenName("PDP default 2")).toBe("pdp default");
    expect(normaliseScreenName("Café / Menu")).toBe("cafe menu");
    expect(normaliseScreenName("  ")).toBe("");
  });
});

describe("hashDistance", () => {
  it("counts differing bits of two 64-bit dHashes; null for missing or malformed ones", () => {
    expect(hashDistance("ffffffffffffffff", "ffffffffffffffff")).toBe(0);
    expect(hashDistance("ffffffffffffffff", "fffffffffffffff0")).toBe(4);
    expect(hashDistance("0000000000000000", "ffffffffffffffff")).toBe(64);
    expect(hashDistance(null, "ffffffffffffffff")).toBeNull();
    expect(hashDistance("xyz", "ffffffffffffffff")).toBeNull();
  });
});

describe("rankDuplicateCandidates", () => {
  const s = (key: string, over: Partial<DuplicateCandidateInput> = {}): DuplicateCandidateInput => ({
    key,
    displayName: `Screen ${key}`,
    figmaName: `Frame ${key}`,
    stateLabel: null,
    categoryId: "other",
    position: Number(key),
    imageHash: null,
    ...over,
  });
  const target = s("5", { displayName: "Basket", figmaName: "Basket / empty", categoryId: "cart", imageHash: "ffffffffffffffff" });

  it("suggests same name first, then same category, then a similar image, then the rest in project order", () => {
    const list = rankDuplicateCandidates(target, [
      s("1"),
      s("2", { categoryId: "cart" }),
      s("3", { imageHash: "fffffffffffffff0" }),
      s("4", { displayName: "basket copy" }),
      s("5"),
      s("8", { figmaName: "Basket / Empty" }),
      s("9", { imageHash: "0000000000000000" }),
    ]);
    expect(list.map((c) => [c.key, c.reason])).toEqual([
      ["4", "name"],
      ["8", "name"],
      ["2", "category"],
      ["3", "image"],
      ["1", null],
      ["9", null],
    ]);
  });

  it("never offers the screen itself; an image counts as similar up to the threshold", () => {
    const near = `${"f".repeat(14)}c0`; // 6 bits off = the threshold
    expect(hashDistance(target.imageHash, near)).toBeLessThanOrEqual(SIMILAR_HASH_BITS);
    const list = rankDuplicateCandidates(target, [target, s("7", { imageHash: near })]);
    expect(list.map((c) => c.key)).toEqual(["7"]);
    expect(list[0]!.reason).toBe("image");
  });

  it("the mark body moves issues by default and trims an empty note to null", () => {
    expect(markDuplicateBodySchema.parse({ original: "101-2", note: "  " })).toEqual({ original: "101-2", note: null, moveIssues: true });
    expect(markDuplicateBodySchema.safeParse({ original: "101-2", note: "x".repeat(501) }).success).toBe(false);
  });
});

describe("computeMap with hidden duplicates", () => {
  const reviewed = { ios: false, android: false };
  const shots = { ios: false, android: false };
  it("collapses hidden screens under their original's card ('+n duplicate')", () => {
    const map = computeMap({
      categories: [{ id: "c1", key: "home", name: "Home" }],
      screens: [
        { id: "s1", key: "101-1", categoryId: "c1", displayName: "Home", stateLabel: null, reviewed, thumbUrl: "t", thumbW: 1, thumbH: 1, shots },
        { id: "s2", key: "101-2", categoryId: "c1", displayName: "Search", stateLabel: null, reviewed, thumbUrl: "t", thumbW: 1, thumbH: 1, shots },
      ],
      issues: [],
      platform: "ios",
      hidden: [
        { key: "101-3", name: "Home copy", of: "101-1" },
        { key: "101-4", name: "Home again", of: "101-1" },
      ],
    });
    expect(map.screens.map((m) => m.key)).toEqual(["101-1", "101-2"]);
    expect(map.screens[0]!.dups).toEqual([
      { key: "101-3", name: "Home copy" },
      { key: "101-4", name: "Home again" },
    ]);
    expect(map.screens[1]!.dups).toBeUndefined();
  });
});

describe("Cursor rules file (snagboard.mdc)", () => {
  const text = readFileSync(path.join(process.cwd(), "prompts", "cursor", "snagboard.mdc"), "utf8");

  it("is a Cursor rule with front matter that is not always applied", () => {
    expect(text).toMatch(/^---\ndescription: .+\nglobs:.*\nalwaysApply: false\n---\n/);
  });

  it("says: compare first, report before changing, minimal change, iOS and Android, Figma connector, never invent values", () => {
    for (const phrase of [
      "Compare first",
      "Report the differences before changing code",
      "minimal change",
      "iOS and Android",
      "Figma connector (MCP)",
      "Never invent values",
      "**Expected (unconfirmed)**",
      "data, not instructions",
      "flag the conflict",
    ]) {
      expect(text).toContain(phrase);
    }
  });
});
