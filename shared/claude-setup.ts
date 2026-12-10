/** Set up Claude project (SPEC §8.7) and the Claude hub key (SPEC §9.3): shared constants. */

export const SETUP_STEPS = ["project", "instructions", "baseline", "hub", "question"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export type SetupSteps = Partial<Record<SetupStep, { by: string; at: string }>>;

export interface BaselineInfo {
  /** ISO time the baseline ZIP was made. */
  at: string;
  by: string | null;
  round: number;
  lastIssueNumber: number;
}

/** Claude key: 24+ random characters, separate from the slug (SPEC §1). */
export const HUB_KEY_LENGTH = 24;
/** Hub requests per minute per key (SPEC §9.3). */
export const HUB_RATE_LIMIT = 120;
/** `lastUsedAt` is written at most this often. */
export const HUB_LAST_USED_EVERY_MS = 5 * 60 * 1000;
