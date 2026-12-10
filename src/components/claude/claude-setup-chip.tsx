"use client";

import { CheckIcon, SparklesIcon } from "lucide-react";
import { useJourneyActions } from "@/components/journey/journey-actions";
import { SETUP_STEPS, setupDoneCount, staleText } from "@/lib/claude-setup/types";
import { useClaudeHub } from "./setup-claude-dialog";

/** Journey card chip (SPEC §8): "Set up Claude · 2/5" → "Claude set up ✓", plus the stale-baseline hint. Opens the wizard. */
export function ClaudeSetupChip({ slug }: { slug: string }) {
  const { data } = useClaudeHub(slug);
  const { openClaudeSetup } = useJourneyActions();
  if (!data) return null;
  const done = setupDoneCount(data.steps);
  const all = done === SETUP_STEPS.length;
  const stale = staleText(data, data.project.round);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={openClaudeSetup}
        data-testid="claude-chip"
        className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none"
      >
        {all ? <CheckIcon className="size-3.5 text-green-700" /> : <SparklesIcon className="size-3.5" />}
        {all ? "Claude set up ✓" : `Set up Claude · ${done}/${SETUP_STEPS.length}`}
      </button>
      {stale ? (
        <button type="button" onClick={openClaudeSetup} className="text-xs text-amber-800 underline-offset-2 hover:underline" data-testid="claude-stale">
          {stale}
        </button>
      ) : null}
    </span>
  );
}
