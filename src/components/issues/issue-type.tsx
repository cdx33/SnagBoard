"use client";

import { cn } from "cn";
import { ISSUE_TYPE_LABEL, ISSUE_TYPES, type IssueType } from "@shared/constants";

/** Issue type (SPEC §1): neutral chip, so it never reads as a severity colour. */
export const TYPE_CHIP = "rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-900 ring-1 ring-sky-200";

export function TypeChip({ type }: { type: IssueType }) {
  return (
    <span className={TYPE_CHIP} data-issue-type={type}>
      {ISSUE_TYPE_LABEL[type]}
    </span>
  );
}

/** One-click optional type picker (SPEC §6.2): click a chip to set it, click it again to clear. */
export function TypeChips({
  value,
  onChange,
  disabled,
  label = "Type (optional)",
}: {
  value: IssueType | null;
  onChange: (next: IssueType | null) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {ISSUE_TYPES.map((t) => {
        const on = value === t;
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? null : t)}
            className={cn(
              "rounded-full px-2 py-0.5 text-xs ring-1 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50",
              on ? "bg-sky-600 text-white ring-sky-600" : "bg-white text-neutral-700 ring-neutral-300 hover:bg-neutral-50",
            )}
          >
            {ISSUE_TYPE_LABEL[t]}
          </button>
        );
      })}
    </div>
  );
}
