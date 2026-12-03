"use client";

import { cn } from "cn";
import type { GlobalChoice } from "@/lib/import/plan";
import { plural } from "@/lib/format";

const OPTIONS: { value: GlobalChoice; label: string; hint: string }[] = [
  { value: "full", label: "Full length only", hint: "Recommended — no double work. Phone views are left out." },
  { value: "phone", label: "Phone view only", hint: "Full-length views are left out." },
  { value: "both", label: "Both", hint: "Keep both, linked as a pair." },
];

export function StepPhoneFull({ pairs, value, onChange }: { pairs: number; value: GlobalChoice; onChange: (v: GlobalChoice) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <p>
        We found {plural(pairs, "screen")} that exist twice: as a phone view and as a full-length view. Which do you
        want to review?
      </p>
      <div role="radiogroup" aria-label="Phone vs full length" className="flex flex-col gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex flex-col items-start gap-0.5 rounded-xl border bg-white p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              value === o.value ? "border-primary ring-primary ring-1" : "hover:border-neutral-300",
            )}
          >
            <span className="font-medium">{o.label}</span>
            <span className="text-muted-foreground text-sm">{o.hint}</span>
          </button>
        ))}
      </div>
      <p className="text-muted-foreground text-sm">You can change this for each pair in the next step.</p>
    </div>
  );
}
