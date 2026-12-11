import { and, isNull, type SQL } from "drizzle-orm";
import { screens } from "../db/schema";

/**
 * B17 (SPEC §5, §6.3): a screen that is neither deleted nor hidden as a duplicate — the screens navigation, counts,
 * the journey, exports and Claude outputs see. Lookups by key (`requireScreen`, `findIssue`) still reach hidden ones.
 */
export const visibleScreen = (): SQL => and(isNull(screens.deletedAt), isNull(screens.duplicateOf))!;
