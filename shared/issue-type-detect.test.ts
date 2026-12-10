import { describe, expect, it } from "vitest";
import { detectIssueType } from "./issue-type-detect";

describe("detectIssueType (B17, SPEC §6.2)", () => {
  it.each([
    ["The badge is missing", "missing"],
    ["Price absent on Android", "missing"],
    ["Promo is not shown", "missing"],
    ["Wrong colour on the button", "colour"],
    ["Wrong color", "colour"],
    ["Should be #542338", "colour"],
    ["Should be #fff not grey", "colour"],
    ["Font looks off", "font"],
    ["Weight should be medium", "font"],
    ["Wrong typeface", "font"],
    ["12px too low", "spacing"],
    ["Off by 4 px", "spacing"],
    ["More padding needed", "spacing"],
    ["Margin too big", "spacing"],
    ["Gap between cards", "spacing"],
    ["Doesn't align with the title", "spacing"],
    ["Text is cut off", "copy"],
    ["Copy should say Add to bag", "copy"],
    ["Wording differs", "copy"],
    ["Typo in heading", "copy"],
    ["Tap does nothing", "behaviour"],
    ["Click goes to home", "behaviour"],
    ["It doesn't scroll", "behaviour"],
    ["It doesn’t scroll", "behaviour"],
    ["Should open the basket", "behaviour"],
    ["Odd behaviour after login", "behaviour"],
  ] as const)("%s → %s", (text, type) => {
    expect(detectIssueType(text)).toBe(type);
  });

  it("takes the first rule in table order", () => {
    // "missing" before "colour" before "font" before "spacing" before "copy" before "behaviour".
    expect(detectIssueType("Colour missing on tap")).toBe("missing");
    expect(detectIssueType("Font colour wrong")).toBe("colour");
    expect(detectIssueType("Text has wrong font")).toBe("font");
    expect(detectIssueType("Tap target gap too small")).toBe("spacing");
  });

  it("matches whole words only, case-insensitive", () => {
    expect(detectIssueType("MISSING")).toBe("missing");
    expect(detectIssueType("Colourful banner")).toBeNull();
    expect(detectIssueType("Texture looks flat")).toBeNull();
    expect(detectIssueType("Tapestry")).toBeNull();
    expect(detectIssueType("Copyright line")).toBeNull();
    expect(detectIssueType("issue #12 again")).toBeNull();
  });

  it("returns null for nothing to go on", () => {
    expect(detectIssueType("")).toBeNull();
    expect(detectIssueType("   ")).toBeNull();
    expect(detectIssueType("Looks wrong")).toBeNull();
  });
});
