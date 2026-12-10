import { LIMITS } from "@shared/constants";

/**
 * B17 (SPEC §6.2): the stored `elementName` when the issue has no element — the first words of the description,
 * at most 60 characters, cut at a word (a single long word is cut hard). Always ≥ 2 characters.
 */
export function nameFromDescription(body: string): string {
  const max = LIMITS.elementName.max;
  const line = body.trim().split(/\r?\n/)[0]!.replace(/\s+/g, " ").trim();
  let name = line;
  if (name.length > max) {
    const cut = name.slice(0, max + 1);
    const space = cut.lastIndexOf(" ");
    name = (space >= LIMITS.elementName.min ? cut.slice(0, space) : name.slice(0, max)).replace(/[\s,.;:–—-]+$/, "");
  }
  return name.length >= LIMITS.elementName.min ? name : "Issue";
}
