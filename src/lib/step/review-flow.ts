import type { Platform } from "@shared/constants";
import type { StepScreen } from "./types";

/** "Review order" (SPEC §6.1): both platforms on each screen, or one platform through every screen. */
export const REVIEW_ORDERS = ["both", "one"] as const;
export type ReviewOrder = (typeof REVIEW_ORDERS)[number];

/**
 * Where "Mark reviewed & next" goes after marking the shown platform:
 * - `platform`: the other platform on the same screen (it has a build shot and isn't reviewed yet);
 * - `screen`: the next screen, shown on `platform`;
 * - `end`: this is the last screen.
 * `missingOther` = the other platform has no build shot on this screen (said in the toast).
 */
export type NextReviewStep =
  | { kind: "platform"; platform: Platform }
  | { kind: "screen"; key: string; index: number; platform: Platform; missingOther: Platform | null }
  | { kind: "end"; missingOther: Platform | null };

type ReviewScreen = Pick<StepScreen, "key" | "reviewed" | "buildShots">;

export function nextReviewStep({
  screens,
  index,
  platform,
  platforms,
  order,
}: {
  screens: readonly ReviewScreen[];
  index: number;
  platform: Platform;
  platforms: readonly Platform[];
  order: ReviewOrder;
}): NextReviewStep {
  const screen = screens[index];
  const both = order === "both" && platforms.length > 1;
  const other = both ? (platforms.find((p) => p !== platform) ?? null) : null;
  if (screen && other && screen.buildShots[other] && !screen.reviewed[other]) return { kind: "platform", platform: other };
  const missingOther = screen && other && !screen.buildShots[other] ? other : null;
  const next = screens[index + 1];
  if (!next) return { kind: "end", missingOther };
  // Both platforms per screen: every screen starts on the first platform again.
  return { kind: "screen", key: next.key, index: index + 1, platform: both ? platforms[0]! : platform, missingOther };
}
