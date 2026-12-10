"use client";

import { cn } from "cn";
import { CircleHelpIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  STAGE_STATUS_LABEL,
  type JourneyAction,
  type JourneyPayload,
  type StageId,
} from "@/lib/journey/types";
import { ClaudeSetupChip } from "@/components/claude/claude-setup-chip";
import { JourneyButton, useJourneyActions } from "./journey-actions";
import { StageMark } from "./stage-mark";

/** Same action as the Next step's (same link or dialog), whatever its label: shown once. */
const same = (a: JourneyAction, b: JourneyAction | null) => {
  if (b === null || a.kind !== b.kind) return false;
  if (a.kind === "href" && b.kind === "href") return a.href === b.href;
  if (a.kind === "dialog" && b.kind === "dialog") return a.dialog === b.dialog && a.template === b.template && a.preset === b.preset;
  return a.label === b.label;
};

/**
 * Dashboard journey card (SPEC §8 item 0): the 8-stage stepper, the selected stage's reason + actions (outline), and the
 * Next step row — the page's one primary button.
 */
export function JourneyCard({ data, slug }: { data: JourneyPayload; slug: string }) {
  const { journey, next } = data;
  const { openGuide } = useJourneyActions();
  const [picked, setPicked] = useState<StageId | null>(null);
  const selected =
    journey.stages.find((s) => s.id === (picked ?? journey.current)) ??
    journey.stages[0]!;
  // The Next step row already offers these; don't show the same button twice.
  const actions = selected.actions.filter(
    (a) => !same(a, next.primary) && !same(a, next.secondary),
  );

  return (
    <section
      aria-labelledby="journey-heading"
      data-testid="journey-card"
      className="flex flex-col gap-4 rounded-xl border bg-white p-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="journey-heading" className="font-medium">
          Project journey
        </h2>
        <span className="text-muted-foreground text-sm">
          Round {journey.round} ·{" "}
          {journey.ready
            ? "Ready for sign-off"
            : `Now: ${journey.stages.find((s) => s.id === journey.current)?.title}`}
        </span>
        <ClaudeSetupChip slug={slug} />
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto"
          onClick={openGuide}
        >
          <CircleHelpIcon /> How it works
        </Button>
      </div>

      <ol
        className="grid grid-cols-2 gap-1 sm:grid-cols-4"
        aria-label="Stages"
      >
        {journey.stages.map((s, i) => (
          <li key={s.id}>
            <button
              type="button"
              data-testid={`stage-${s.id}`}
              data-status={s.status}
              aria-pressed={s.id === selected.id}
              aria-current={s.status === "current" ? "step" : undefined}
              onClick={() => setPicked(s.id)}
              className={cn(
                "flex w-full flex-col items-start gap-0.5 rounded-lg border px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                s.id === selected.id
                  ? "border-indigo-600 bg-indigo-50/60"
                  : "border-transparent hover:bg-neutral-50",
              )}
            >
              <span className="flex items-start gap-1.5 text-sm leading-5 font-medium">
                <StageMark status={s.status} />
                <span className="min-w-0">
                  {i + 1}. {s.title}
                </span>
              </span>
              <span
                className={cn(
                  "pl-5.5 text-xs",
                  s.status === "current"
                    ? "text-indigo-700"
                    : "text-muted-foreground",
                )}
              >
                {STAGE_STATUS_LABEL[s.status]}
                {s.optional ? " · optional" : ""}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-neutral-50 px-3 py-2"
        data-testid="stage-detail"
      >
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-medium">{selected.title}</span>
          <span className="text-muted-foreground text-sm">
            {selected.reason}
          </span>
          {selected.detail ? (
            <span className="text-muted-foreground text-xs">
              {selected.detail}
            </span>
          ) : null}
        </div>
        {actions.length > 0 ? (
          <div className="ml-auto flex flex-wrap gap-2">
            {actions.map((a) => (
              <JourneyButton key={a.label} action={a} />
            ))}
          </div>
        ) : null}
      </div>

      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3"
        data-testid="next-step"
      >
        <p className="text-sm">
          <span className="font-medium">Next step: </span>
          {next.sentence}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {next.secondary ? (
            <JourneyButton action={next.secondary} variant="link" />
          ) : null}
          <JourneyButton
            action={next.primary}
            variant="default"
            testId="next-step-primary"
          />
        </div>
      </div>
    </section>
  );
}
