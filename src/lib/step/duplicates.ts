import { z } from "zod";

/**
 * Mark screen as duplicate (SPEC §6.3): which screens to suggest as the original. Pure; the server feeds it the
 * project's visible screens.
 */

export interface DuplicateCandidateInput {
  key: string;
  displayName: string;
  figmaName: string;
  stateLabel: string | null;
  categoryId: string;
  position: number;
  imageHash: string | null;
}

export type CandidateReason = "name" | "category" | "image";

/** Lowercase, punctuation and repeated spaces dropped, trailing copy markers ("copy", "2") removed. */
export function normaliseScreenName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/(\s+(copy|duplicate|dup))?(\s+\d+)?\s*$/u, "")
    .trim();
}

/** Bits that differ between two 16-hex dHashes (64 bits); null when either is missing or malformed. */
export function hashDistance(a: string | null, b: string | null): number | null {
  if (!a || !b || !/^[0-9a-f]{16}$/i.test(a) || !/^[0-9a-f]{16}$/i.test(b)) return null;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x > 0n) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

/** dHashes this close (of 64 bits) count as "looks the same". */
export const SIMILAR_HASH_BITS = 6;

/**
 * The other screens, suggested first: same display name or Figma name (normalised), then same category, then a
 * similar image hash; the rest in project order. Each carries the reason it was suggested.
 */
export function rankDuplicateCandidates<T extends DuplicateCandidateInput>(target: DuplicateCandidateInput, screens: readonly T[]): (T & { reason: CandidateReason | null })[] {
  const names = new Set([normaliseScreenName(target.displayName), normaliseScreenName(target.figmaName)].filter(Boolean));
  const scored = screens
    .filter((s) => s.key !== target.key)
    .map((s) => {
      const sameName = names.has(normaliseScreenName(s.displayName)) || names.has(normaliseScreenName(s.figmaName));
      const d = hashDistance(target.imageHash, s.imageHash);
      const reason: CandidateReason | null = sameName ? "name" : s.categoryId === target.categoryId ? "category" : d !== null && d <= SIMILAR_HASH_BITS ? "image" : null;
      const rank = reason === "name" ? 0 : reason === "category" ? 1 : reason === "image" ? 2 : 3;
      // Within the same rank: a closer image first, then nearest in the project.
      return { s: { ...s, reason }, rank, d: d ?? 64, near: Math.abs(s.position - target.position) };
    });
  scored.sort((a, b) => a.rank - b.rank || a.d - b.d || a.near - b.near || a.s.position - b.s.position);
  return scored.map((x) => x.s);
}

/** `POST …/s/[key]/duplicate` body (SPEC §6.3). */
export const markDuplicateBodySchema = z.object({
  original: z.string().trim().min(1).max(200),
  note: z
    .string()
    .trim()
    .max(500, "Keep the note under 500 characters.")
    .nullish()
    .transform((v) => (v ? v : null)),
  moveIssues: z.boolean().default(true),
});
export type MarkDuplicateBody = z.infer<typeof markDuplicateBodySchema>;

/** `POST …/s/[key]/unhide` body: `undoMove` = the Undo toast (moves unchanged issues back). */
export const unhideBodySchema = z.object({ undoMove: z.boolean().default(false) });

export interface MarkDuplicateResult {
  key: string;
  original: { key: string; name: string };
  moved: number[];
  kept: number;
  /** Shots added to the original because it had none on that platform. */
  copiedShots: number;
  firstPassCompletedAt: string | null;
}

export interface DuplicateCandidate {
  key: string;
  displayName: string;
  stateLabel: string | null;
  categoryName: string;
  thumbUrl: string;
  thumbW: number;
  thumbH: number;
  reason: CandidateReason | null;
}

export interface DuplicateCandidates {
  candidates: DuplicateCandidate[];
  /** The screen's live issues (the dialog lists them with the move choice). */
  issues: { number: number; elementName: string; target: string }[];
}

export interface HiddenScreen {
  key: string;
  displayName: string;
  stateLabel: string | null;
  thumbUrl: string;
  duplicateOf: string;
  duplicateOfName: string;
  note: string | null;
  markedAt: string | null;
  markedBy: string | null;
  /** Live issues still on the hidden screen (kept there). */
  issueCount: number;
}

export const REASON_LABEL: Record<CandidateReason, string> = { name: "Same name", category: "Same category", image: "Looks the same" };
