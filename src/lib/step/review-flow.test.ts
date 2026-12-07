import { describe, expect, it } from "vitest";
import type { StepBuildShot } from "./types";
import { nextReviewStep } from "./review-flow";

const shot = (platform: "ios" | "android") => ({ id: platform, platform }) as StepBuildShot;
const screen = (key: string, o: { ios?: boolean; android?: boolean; iosShot?: boolean; androidShot?: boolean } = {}) => ({
  key,
  reviewed: { ios: o.ios ? { at: "x", by: null } : null, android: o.android ? { at: "x", by: null } : null },
  buildShots: { ios: o.iosShot === false ? null : shot("ios"), android: o.androidShot === false ? null : shot("android") },
});
const BOTH = ["ios", "android"] as const;

describe("nextReviewStep", () => {
  it("both per screen: goes to the other platform on the same screen when it has a shot and isn't reviewed", () => {
    const screens = [screen("a"), screen("b")];
    expect(nextReviewStep({ screens, index: 0, platform: "ios", platforms: BOTH, order: "both" })).toEqual({ kind: "platform", platform: "android" });
  });

  it("both per screen: other already reviewed → next screen, starting on the first platform", () => {
    const screens = [screen("a", { ios: true }), screen("b")];
    expect(nextReviewStep({ screens, index: 0, platform: "android", platforms: BOTH, order: "both" })).toEqual({
      kind: "screen",
      key: "b",
      index: 1,
      platform: "ios",
      missingOther: null,
    });
  });

  it("both per screen: other has no shot → next screen and says so", () => {
    const screens = [screen("a", { androidShot: false }), screen("b")];
    expect(nextReviewStep({ screens, index: 0, platform: "ios", platforms: BOTH, order: "both" })).toMatchObject({
      kind: "screen",
      key: "b",
      missingOther: "android",
    });
  });

  it("one platform at a time: stays on the shown platform", () => {
    const screens = [screen("a"), screen("b")];
    expect(nextReviewStep({ screens, index: 0, platform: "android", platforms: BOTH, order: "one" })).toEqual({
      kind: "screen",
      key: "b",
      index: 1,
      platform: "android",
      missingOther: null,
    });
  });

  it("last screen: end (or the other platform first)", () => {
    const screens = [screen("a"), screen("b", { android: true })];
    expect(nextReviewStep({ screens, index: 1, platform: "ios", platforms: BOTH, order: "both" })).toEqual({ kind: "end", missingOther: null });
    expect(nextReviewStep({ screens: [screen("a")], index: 0, platform: "ios", platforms: BOTH, order: "both" })).toEqual({
      kind: "platform",
      platform: "android",
    });
  });

  it("one-platform projects never switch", () => {
    const screens = [screen("a"), screen("b")];
    expect(nextReviewStep({ screens, index: 0, platform: "ios", platforms: ["ios"], order: "both" })).toMatchObject({ kind: "screen", platform: "ios" });
  });
});
