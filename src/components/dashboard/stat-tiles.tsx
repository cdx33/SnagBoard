import { cn } from "cn";
import Link from "next/link";
import { dashboardHref, type DashboardFilters } from "@/lib/dashboard/filters";
import type { StatCounts } from "@/lib/stats-types";

interface Tile {
  id: string;
  label: string;
  value: number;
  hint?: string;
  filter: Partial<DashboardFilters>;
  tone?: string;
}

/** Number tiles (SPEC §8). Each links to the issue list filtered the same way. */
export function StatTiles({ slug, counts, round }: { slug: string; counts: StatCounts; round: number }) {
  const tiles: Tile[] = [
    { id: "open", label: "Open", value: counts.open, filter: { status: "open" } },
    { id: "persisting", label: "Persisting", value: counts.persisting, hint: "Still there after re-check", filter: { status: "open", group: "persisting" } },
    { id: "not-rechecked", label: "Not re-checked yet", value: counts.notRechecked, hint: "From earlier rounds", filter: { status: "open", group: "not_rechecked" } },
    { id: "new", label: "New this round", value: counts.newThisRound, hint: `Found in round ${round}`, filter: { status: "all", group: "new" } },
    { id: "resolved", label: "Resolved", value: counts.resolved, hint: round > 1 ? `${counts.resolvedThisRound} this round` : undefined, filter: { status: "resolved" }, tone: "text-emerald-700" },
    { id: "wont-fix", label: "Won't fix", value: counts.wontFix, filter: { status: "wont_fix" } },
    { id: "suggested", label: "Suggested", value: counts.suggested, hint: "Waiting for a decision", filter: { status: "suggested" }, tone: "text-purple-700" },
  ];
  return (
    <ul aria-label="Issue numbers" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {tiles.map((t) => (
        <li key={t.id}>
          <Link
            href={dashboardHref(slug, t.filter)}
            data-testid={`tile-${t.id}`}
            aria-label={`${t.label}: ${t.value}`}
            className="flex h-full flex-col gap-0.5 rounded-xl border bg-white p-3 outline-none transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            <span className={cn("text-2xl font-semibold tabular-nums", t.tone)}>{t.value}</span>
            <span className="text-sm font-medium">{t.label}</span>
            {t.hint ? <span className="text-muted-foreground text-xs">{t.hint}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
