import { cn } from "cn";
import Link from "next/link";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { dashboardHref, type DashboardFilters } from "@/lib/dashboard/filters";
import type { StatCounts } from "@/lib/stats-types";

interface Tile {
  id: string;
  label: string;
  key: keyof StatCounts;
  hint?: (c: StatCounts) => string | undefined;
  filter: Partial<DashboardFilters>;
  tone?: string;
}

/**
 * Number tiles (SPEC §8). Each links to the issue list filtered the same way; with two platforms each tile also
 * shows the iOS / Android split, each part linking to the list filtered by that platform.
 */
export function StatTiles({
  slug,
  counts,
  byPlatform,
  platforms,
  round,
  base = {},
}: {
  slug: string;
  counts: StatCounts;
  byPlatform: Partial<Record<Platform, StatCounts>>;
  platforms: readonly Platform[];
  round: number;
  /** Filters kept on every link (e.g. the platform filter). */
  base?: Partial<DashboardFilters>;
}) {
  const tiles: Tile[] = [
    { id: "open", label: "Open", key: "open", filter: { status: "open" } },
    { id: "persisting", label: "Persisting", key: "persisting", hint: () => "Still there after re-check", filter: { status: "open", group: "persisting" } },
    { id: "not-rechecked", label: "Not re-checked yet", key: "notRechecked", hint: () => "From earlier rounds", filter: { status: "open", group: "not_rechecked" } },
    { id: "new", label: "New this round", key: "newThisRound", hint: () => `Found in round ${round}`, filter: { status: "all", group: "new" } },
    {
      id: "resolved",
      label: "Resolved",
      key: "resolved",
      hint: (c) => (round > 1 ? `${c.resolvedThisRound} this round` : undefined),
      filter: { status: "resolved" },
      tone: "text-green-700",
    },
    { id: "wont-fix", label: "Won't fix", key: "wontFix", filter: { status: "wont_fix" } },
    { id: "suggested", label: "Suggested", key: "suggested", hint: () => "Waiting for a decision", filter: { status: "suggested" }, tone: "text-purple-700" },
  ];
  const split = platforms.length > 1;
  const empty = tiles.every((t) => counts[t.key] === 0);
  return (
    <div className="flex flex-col gap-2">
    <ul aria-label="Issue numbers" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {tiles.map((t) => {
        const value = counts[t.key];
        const hint = t.hint?.(counts);
        return (
          <li key={t.id} className="flex h-full flex-col rounded-xl border bg-white transition-colors hover:border-indigo-300">
            <Link
              href={dashboardHref(slug, { ...base, ...t.filter })}
              data-testid={`tile-${t.id}`}
              aria-label={`${t.label}: ${value}`}
              className="flex flex-1 flex-col gap-0.5 rounded-xl p-3 outline-none hover:bg-indigo-50/40 focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              <span className={cn("text-2xl font-semibold tabular-nums", t.tone)}>{value}</span>
              <span className="text-sm font-medium">{t.label}</span>
              {hint ? <span className="text-muted-foreground text-xs">{hint}</span> : null}
            </Link>
            {split ? (
              <div className="flex gap-2 border-t px-3 py-1.5 text-xs" data-testid={`tile-${t.id}-split`}>
                {platforms.map((p) => {
                  const n = byPlatform[p]?.[t.key] ?? 0;
                  return (
                    <Link
                      key={p}
                      href={dashboardHref(slug, { ...base, ...t.filter, platform: p })}
                      aria-label={`${t.label} on ${PLATFORM_LABEL[p]}: ${n}`}
                      data-testid={`tile-${t.id}-${p}`}
                      className="text-muted-foreground rounded hover:text-indigo-700 hover:underline focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:outline-none"
                    >
                      {PLATFORM_LABEL[p]} <span className="font-medium tabular-nums text-neutral-800">{n}</span>
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
      {empty ? (
        <p className="text-muted-foreground text-sm" data-testid="tiles-empty">
          No issues yet. Open a screen and click the design or build shot where they differ to log one.
        </p>
      ) : null}
    </div>
  );
}
