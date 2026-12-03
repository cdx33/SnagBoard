import { customAlphabet } from "nanoid";
import { SLUG_ALPHABET, SLUG_LENGTH } from "./constants";

/** 12-char unguessable project slug (SPEC §2). */
export const newProjectSlug = customAlphabet(SLUG_ALPHABET, SLUG_LENGTH);

const slugPattern = new RegExp(`^[${SLUG_ALPHABET}]{${SLUG_LENGTH}}$`);
export function isProjectSlug(value: string): boolean {
  return slugPattern.test(value);
}
