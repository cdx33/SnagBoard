import { PLATFORM_LABEL } from "@shared/constants";
import type { IssueDto } from "./types";

/** Compact progress chips (SPEC §6.2) from the issue row alone — no event queries. Pure, unit-tested. */
export type ProgressChip = { kind: "unconfirmed" | "sent" | "fixed" | "verified"; label: string; title: string };

export function needsSeverityConfirm(i: Pick<IssueDto, "status" | "severity" | "severityConfirmed">): boolean {
  return i.status === "open" && i.severity !== "P3" && !i.severityConfirmed;
}

export function progressChips(
  i: Pick<IssueDto, "status" | "severity" | "severityConfirmed" | "jiraKey" | "lastSentTo" | "progress"> & { platforms: readonly unknown[] },
  opts: { split: boolean; withJira?: boolean },
): ProgressChip[] {
  if (i.status === "suggested") return [];
  const out: ProgressChip[] = [];
  if (needsSeverityConfirm(i)) out.push({ kind: "unconfirmed", label: "Severity?", title: "Severity set by Claude — confirm it in the thread" });
  if (i.jiraKey === null && i.lastSentTo !== null) out.push({ kind: "sent", label: "Sent", title: "Handed off with Send to…" });
  const on = (list: readonly string[]) =>
    opts.split && list.length < i.platforms.length ? ` ${list.map((p) => PLATFORM_LABEL[p as keyof typeof PLATFORM_LABEL]).join(", ")}` : "";
  const { fixed, verified } = i.progress;
  if (verified.length > 0) {
    out.push({ kind: "verified", label: `Verified${on(verified)}`, title: "Fixed in a later round than it was logged" });
  } else if (fixed.length > 0 && fixed.length < i.platforms.length) {
    out.push({ kind: "fixed", label: `Fixed${on(fixed)}`, title: "Fixed on some platforms" });
  }
  return out;
}
