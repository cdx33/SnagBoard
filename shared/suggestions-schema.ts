import { z } from "zod";
import { LIMITS, SEVERITIES } from "./constants";
import { screenKeySchema } from "./package-schema";

/** Claude suggestions — `snag-suggestions@1` (docs/PACKAGE-FORMAT.md §3). */
export const SUGGESTIONS_FORMAT = "snag-suggestions@1";

const unit = z.number().min(0).max(1);

const common = {
  screenKey: screenKeySchema,
  target: z.enum(["design", "build"]),
  x: unit,
  y: unit,
  elementName: z.string().trim().min(LIMITS.elementName.min).max(LIMITS.elementName.max),
  body: z.string().trim().min(LIMITS.issueBody.min).max(LIMITS.issueBody.max),
  severity: z.enum(SEVERITIES).default("P2"),
};

export const suggestionSchema = z.discriminatedUnion("shape", [
  z.object({ ...common, shape: z.literal("pin") }).strict(),
  z.object({ ...common, shape: z.literal("box"), w: unit, h: unit }).strict(),
]);

export const suggestionsSchema = z.object({
  format: z.literal(SUGGESTIONS_FORMAT, { error: `format must be "${SUGGESTIONS_FORMAT}"` }),
  project: z.string().min(1),
  suggestions: z
    .array(suggestionSchema)
    .min(1, "No suggestions in the list")
    .max(LIMITS.suggestionsPerPaste, `At most ${LIMITS.suggestionsPerPaste} suggestions per paste`),
});

export type Suggestion = z.infer<typeof suggestionSchema>;
export type SuggestionsPayload = z.infer<typeof suggestionsSchema>;
