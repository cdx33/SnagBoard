import type { IssueStatus } from "@shared/constants";

/** Duplicate rules (SPEC §5), shared by the PATCH route, Paste from Claude and the lists. */

export interface DuplicateSubject {
  number: number;
  status: IssueStatus;
  /** Whether any live issue already points at this one as its original. */
  hasDuplicates: boolean;
}

export interface DuplicateTarget {
  number: number;
  status: IssueStatus;
  duplicateOf: number | null;
  deleted: boolean;
}

/** Why `subject` can't be marked as a duplicate of `target` (null = fine). `target` null = no such issue. */
export function duplicateProblem(subject: DuplicateSubject, targetNumber: number, target: DuplicateTarget | null): string | null {
  if (targetNumber === subject.number) return "An issue can't be a duplicate of itself.";
  if (subject.status === "suggested") return `#${subject.number} is still suggested — accept or reject it first.`;
  if (subject.hasDuplicates) return `#${subject.number} has duplicates of its own — mark those as duplicates of #${targetNumber} first.`;
  if (!target) return `Issue #${targetNumber} doesn't exist.`;
  if (target.deleted) return `Issue #${targetNumber} was deleted.`;
  if (target.status === "suggested") return `#${targetNumber} is still suggested — accept it first.`;
  if (target.duplicateOf !== null) return `#${targetNumber} is itself a duplicate of #${target.duplicateOf} — use #${target.duplicateOf}.`;
  return null;
}

export interface Grouped<T> {
  issue: T;
  /** Duplicates of this issue that are in the same list, by number. */
  duplicates: T[];
}

/**
 * Groups a list for display (SPEC §8): duplicates sit under their original when the original is in the list;
 * otherwise they stay as normal rows (the caller shows a "Duplicate of #n" chip). Keeps the list's order.
 */
export function groupDuplicates<T extends { number: number; duplicateOf: number | null }>(list: readonly T[]): Grouped<T>[] {
  const present = new Set(list.map((i) => i.number));
  const under = new Map<number, T[]>();
  for (const i of list) {
    if (i.duplicateOf !== null && present.has(i.duplicateOf)) {
      const arr = under.get(i.duplicateOf) ?? [];
      arr.push(i);
      under.set(i.duplicateOf, arr);
    }
  }
  return list
    .filter((i) => i.duplicateOf === null || !present.has(i.duplicateOf))
    .map((i) => ({ issue: i, duplicates: (under.get(i.number) ?? []).sort((a, b) => a.number - b.number) }));
}
