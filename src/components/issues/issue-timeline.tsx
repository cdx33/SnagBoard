"use client";

import { cn } from "cn";
import useSWR from "swr";
import { POLL_INTERVAL_MS } from "@shared/constants";
import { getJson } from "@/lib/api-client";
import { formatAgo, formatDateTime } from "@/lib/format";
import type { TimelineKind, TimelineStep } from "@/lib/issues/timeline";
import { issuePath } from "@/lib/issues/types";

const DOT: Record<TimelineKind, string> = {
  logged: "bg-neutral-400",
  accepted: "bg-neutral-400",
  sent: "bg-indigo-500",
  jira: "bg-indigo-500",
  proposal: "bg-violet-500",
  confirmed: "bg-neutral-400",
  fixed: "bg-green-600",
  verified: "bg-green-600",
  wont_fix: "bg-neutral-400",
  reopened: "bg-amber-500",
  still_there: "bg-amber-500",
  moved: "bg-neutral-400",
};

/** The thread's Progress timeline (SPEC §6.2): Logged → Sent / Jira / Proposal → Fixed → Verified, from events. */
export function IssueTimeline({ slug, number, version }: { slug: string; number: number; version: number }) {
  // The issue's version in the key refetches right after a change on this issue; the poll catches the rest.
  const { data, error } = useSWR(number > 0 ? `${issuePath(slug, number)}/timeline?v=${version}` : null, (url: string) => getJson<{ steps: TimelineStep[] }>(url), {
    refreshInterval: POLL_INTERVAL_MS,
    refreshWhenHidden: false,
    keepPreviousData: true,
  });
  if (number === 0) return null;
  return (
    <section aria-label="Progress" className="flex flex-col gap-1.5 border-t pt-3" data-testid="issue-timeline">
      <h3 className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">Progress</h3>
      {error && !data ? <p className="text-muted-foreground text-xs">Couldn&apos;t load the progress.</p> : null}
      {!data && !error ? <p className="text-muted-foreground text-xs">Loading…</p> : null}
      {data ? (
        <ol className="flex flex-col">
          {data.steps.map((s, i) => (
            <li key={`${s.at}-${i}`} className="relative flex gap-2 pb-1.5 text-xs last:pb-0" data-kind={s.kind}>
              {i < data.steps.length - 1 ? <span aria-hidden className="absolute top-2.5 bottom-0 left-[3px] w-px bg-neutral-200" /> : null}
              <span aria-hidden className={cn("mt-1 size-[7px] shrink-0 rounded-full", DOT[s.kind])} />
              <span className="min-w-0 flex-1">
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" className="font-medium text-neutral-800 underline underline-offset-2" data-testid="timeline-proposal">
                    {s.text}
                  </a>
                ) : (
                  <span className="font-medium text-neutral-800">{s.text}</span>
                )}
                <span className="text-muted-foreground">
                  {s.by ? ` · ${s.by}` : ""} ·{" "}
                  <time dateTime={s.at} title={formatDateTime(s.at)}>
                    {formatAgo(s.at)}
                  </time>
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
