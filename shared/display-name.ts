import { z } from "zod";
import { LIMITS } from "./constants";

/** Trust-based display name (SPEC §2): 2–40 chars, shown but never used for permissions. */
export const displayNameSchema = z
  .string()
  .trim()
  .min(LIMITS.displayName.min, `Use at least ${LIMITS.displayName.min} characters`)
  .max(LIMITS.displayName.max, `Use at most ${LIMITS.displayName.max} characters`);
