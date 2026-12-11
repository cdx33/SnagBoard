import type { IssueStatus, Severity } from "@shared/constants";
import type { MarkerTone } from "@/lib/issues/rules";

/** SPEC §6.2 colours: P1 red, P2 amber, P3 blue; resolved green; won't fix grey; suggested purple dashed. */
export const MARKER_FILL: Record<MarkerTone, string> = {
  P1: "bg-red-600 text-white border-red-700",
  P2: "bg-amber-500 text-white border-amber-600",
  P3: "bg-blue-600 text-white border-blue-700",
  resolved: "bg-green-600 text-white border-green-700",
  wont_fix: "bg-neutral-400 text-white border-neutral-500",
  suggested: "bg-purple-100 text-purple-800 border-purple-600 border-dashed",
};

export const BOX_OUTLINE: Record<MarkerTone, string> = {
  P1: "border-red-600 bg-red-500/8",
  P2: "border-amber-500 bg-amber-400/10",
  P3: "border-blue-600 bg-blue-500/8",
  resolved: "border-green-600 bg-green-500/8",
  wont_fix: "border-neutral-400 bg-neutral-400/8",
  suggested: "border-purple-600 border-dashed bg-purple-500/8",
};

export const SEVERITY_CHIP: Record<Severity, string> = {
  P1: "bg-red-100 text-red-800 ring-red-200",
  P2: "bg-amber-100 text-amber-900 ring-amber-200",
  P3: "bg-blue-100 text-blue-800 ring-blue-200",
};

export const STATUS_CHIP: Record<IssueStatus, string> = {
  open: "bg-white text-neutral-700 ring-neutral-300",
  resolved: "bg-green-100 text-green-800 ring-green-200",
  wont_fix: "bg-neutral-100 text-neutral-600 ring-neutral-300",
  suggested: "bg-purple-100 text-purple-800 ring-purple-200",
};

/** Jira key chip: neutral, so it never reads as a severity colour. */
export const JIRA_CHIP = "rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-neutral-800 ring-1 ring-neutral-300";
/** B19: the Venn proposal link chip (thread, issue lists). */
export const PROPOSAL_CHIP = "rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-800 ring-1 ring-violet-200";

export const SEVERITY_HELP = "P1 = broken or wrong content/function · P2 = visibly different from design · P3 = polish";
