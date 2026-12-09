"use client";

import { cn } from "cn";
import Link from "next/link";
import useSWR from "swr";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { getJson } from "@/lib/api-client";
import { journeyKey, type JourneyPayload } from "@/lib/journey/types";
import { JourneyButton, useJourneyActions } from "./journey-actions";
import { StageBar, StageMark } from "./stage-mark";

/** Polls the journey with the step view's other data (10 s, ETag). */
export function useJourney(slug: string, fallback?: JourneyPayload) {
  return useSWR(
    journeyKey(slug),
    (url: string) => getJson<JourneyPayload>(url),
    {
      refreshInterval: 10_000,
      fallbackData: fallback,
      revalidateOnFocus: true,
    },
  );
}

/**
 * Compact journey for top bars (SPEC §6.1): "3/8 · Screenshots" + an 8-segment bar; the popover lists the stages, the next
 * step and the guide. Chip from lg; label from xl (2xl on the step view, where the screen name needs the room).
 */
export function JourneyCompact({
  slug,
  data,
  dashboard = false,
  wide = false,
}: {
  slug: string;
  data: JourneyPayload | undefined;
  dashboard?: boolean;
  wide?: boolean;
}) {
  const { openGuide } = useJourneyActions();
  // Same size while loading, so the top bar doesn't shift when it arrives.
  if (!data)
    return (
      <span aria-hidden className="hidden h-7 shrink-0 items-center gap-2 rounded-md border px-2 lg:flex">
        <span className="h-1.5 w-[78px] rounded-full bg-neutral-100" />
        <span className="w-6" />
        <span className={cn("hidden w-24", wide ? "xl:inline" : "2xl:inline")} />
      </span>
    );
  const { journey, next } = data;
  const current = journey.stages.find((s) => s.id === journey.current);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-tour="journey"
          data-testid="journey-compact"
          title={`Project journey: stage ${journey.index} of 8 — ${current?.title}. Click for the full journey.`}
          className="hidden shrink-0 items-center gap-2 rounded-md border px-2 py-1 text-xs outline-none hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-indigo-500 lg:flex"
        >
          <StageBar statuses={journey.stages.map((s) => s.status)} />
          <span className="tabular-nums">
            {journey.ready ? "8/8" : `${journey.index}/8`}
          </span>
          {/* On the step view the screen name needs the room up to 2xl (`wide` = dashboard / Features top bar). */}
          <span className={cn("hidden max-w-36 truncate font-medium", wide ? "xl:inline" : "2xl:inline")}>
            {journey.ready ? "Ready for sign-off" : current?.title}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-96 p-3"
        data-testid="journey-popover"
      >
        <p className="mb-2 text-sm font-medium">
          Project journey · Round {journey.round}
        </p>
        <ol className="flex flex-col gap-1.5">
          {journey.stages.map((s, i) => (
            <li
              key={s.id}
              className="flex gap-2 text-sm"
              aria-current={s.status === "current" ? "step" : undefined}
            >
              <StageMark status={s.status} className="mt-0.5" />
              <span className="min-w-0">
                <span
                  className={s.status === "current" ? "font-medium" : undefined}
                >
                  {i + 1}. {s.title}
                </span>
                <span
                  className="text-muted-foreground block truncate text-xs"
                  title={s.reason}
                >
                  {s.reason}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-col gap-2 border-t pt-3">
          <p className="text-sm">{next.sentence}</p>
          <div className="flex flex-wrap items-center gap-2">
            <JourneyButton action={next.primary} variant="default" />
            <Button variant="link" size="sm" onClick={openGuide}>
              How Snagboard works
            </Button>
            {dashboard ? null : (
              <Button asChild variant="link" size="sm" className="ml-auto">
                <Link href={`/p/${slug}/dashboard`}>Dashboard</Link>
              </Button>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
