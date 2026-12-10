import type { Platform } from "@shared/constants";
/** Set up Claude project (SPEC §8.7): the client view of a project's Claude hub row. Plain data. */

import { SETUP_STEPS, type BaselineInfo, type SetupStep, type SetupSteps } from "@shared/claude-setup";

export { SETUP_STEPS, type BaselineInfo, type SetupStep };

export const SETUP_STEP_TITLE: Record<SetupStep, string> = {
  project: "Create the Claude Project",
  instructions: "Paste the instructions",
  baseline: "Upload the baseline",
  hub: "Connect the live hub",
  question: "Ask the first question",
};

export interface ClaudeHubState {
  /** The caller is unlocked as team (may enable / rotate the key and see the URL). */
  isTeam: boolean;
  project: { name: string; slug: string; round: number; platforms: Platform[] };
  enabled: boolean;
  /** Hub index URL — team only; null for link holders or when there is no key yet. */
  url: string | null;
  keyCreatedAt: string | null;
  lastUsedAt: string | null;
  steps: SetupSteps;
  baseline: BaselineInfo | null;
  /** Issues created since the baseline (not suggested, deleted or duplicates). */
  newSinceBaseline: number;
  /** The baseline should be refreshed (new issues, or the round moved on). */
  stale: boolean;
}

/** SPEC §8.7: stale when issues were created since the baseline, or the round moved on. No baseline = not stale (nothing to refresh). */
export function isBaselineStale(baseline: Pick<BaselineInfo, "round"> | null, newSince: number, currentRound: number): boolean {
  if (!baseline) return false;
  return newSince > 0 || currentRound > baseline.round;
}

export function setupDoneCount(steps: ClaudeHubState["steps"]): number {
  return SETUP_STEPS.filter((s) => steps[s]).length;
}

export function staleText(s: Pick<ClaudeHubState, "baseline" | "newSinceBaseline" | "stale">, currentRound: number): string | null {
  if (!s.baseline || !s.stale) return null;
  if (s.newSinceBaseline > 0) return `${s.newSinceBaseline} new issue${s.newSinceBaseline === 1 ? "" : "s"} since baseline — refresh?`;
  if (currentRound > s.baseline.round) return `Round ${currentRound} started since the baseline — refresh?`;
  return null;
}
