import { cn } from "cn";
import { ListChecksIcon, PartyPopperIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import { ISSUE_TYPE_LABEL, ISSUE_TYPES, PLATFORM_LABEL, SEVERITIES, type Platform } from "@shared/constants";
import { compareFeatures } from "@shared/features";
import { SEVERITY_CHIP } from "@/components/issues/issue-styles";
import { dashboardHref } from "@/lib/dashboard/filters";
import type { ProjectFeaturesData } from "@/lib/features/types";
import type { FeatureStats, ProjectStats } from "@/lib/stats-types";
import { stepPath } from "@/lib/step/types";

const card = "flex flex-col gap-3 rounded-xl border bg-white p-5";

/** By severity (open issues). */
export function SeverityCard({ slug, bySeverity }: { slug: string; bySeverity: ProjectStats["bySeverity"] }) {
  return (
    <section aria-label="By severity" className={card}>
      <h2 className="font-medium">By severity</h2>
      <ul className="flex gap-3">
        {SEVERITIES.map((s) => (
          <li key={s} className="flex-1">
            <Link
              href={dashboardHref(slug, { status: "open", severity: s })}
              aria-label={`${s} open: ${bySeverity[s]}`}
              className={cn("flex flex-col rounded-lg px-3 py-2 ring-1 outline-none focus-visible:ring-2", SEVERITY_CHIP[s])}
            >
              <span className="text-xl font-semibold tabular-nums">{bySeverity[s]}</span>
              <span className="text-xs font-medium">{s} open</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** By type (open issues per type + "No type"), SPEC §8. */
export function TypeCard({ slug, byType }: { slug: string; byType: ProjectStats["byType"] }) {
  const rows = [...ISSUE_TYPES.map((t) => ({ key: t, label: ISSUE_TYPE_LABEL[t] })), { key: "none" as const, label: "No type" }];
  return (
    <section aria-label="By type" className={card}>
      <h2 className="font-medium">By type</h2>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        {rows.map((r) => (
          <li key={r.key}>
            <Link
              href={dashboardHref(slug, { status: "open", type: r.key })}
              aria-label={`${r.label} open: ${byType[r.key]}`}
              className={cn("flex justify-between rounded px-1 py-0.5 hover:bg-neutral-50", byType[r.key] === 0 && "text-muted-foreground")}
            >
              <span>{r.label}</span>
              <span className="tabular-nums">{byType[r.key]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** By category: open / resolved / total. */
export function CategoryCard({ slug, rows }: { slug: string; rows: ProjectStats["byCategory"] }) {
  return (
    <section aria-label="By category" className={cn(card, "lg:col-span-2")}>
      <h2 className="font-medium">By category</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground text-left text-xs">
            <th scope="col" className="pb-1 font-medium">
              Category
            </th>
            <th scope="col" className="w-16 pb-1 text-right font-medium">
              Open
            </th>
            <th scope="col" className="w-20 pb-1 text-right font-medium">
              Resolved
            </th>
            <th scope="col" className="w-16 pb-1 text-right font-medium">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.key} className="border-t">
              <th scope="row" className="py-1.5 text-left font-normal">
                <Link href={dashboardHref(slug, { status: "all", category: c.key })} className="hover:underline">
                  {c.name}
                </Link>
              </th>
              <td className="text-right tabular-nums">{c.open}</td>
              <td className="text-right tabular-nums">{c.resolved}</td>
              <td className="text-right tabular-nums">{c.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** Top 8 screens by open issues; click to jump. */
export function TopScreensCard({ slug, rows }: { slug: string; rows: ProjectStats["topScreens"] }) {
  return (
    <section aria-label="Screens with most open issues" className={card}>
      <h2 className="font-medium">Screens with most open issues</h2>
      {rows.length === 0 ? (
        <EmptyState
          icon={PartyPopperIcon}
          text="No open issues on any screen. Check the next step above for what to do now."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href={dashboardHref(slug, { status: "all" })}>See all issues</Link>
            </Button>
          }
        />
      ) : (
        <ol className="flex flex-col">
          {rows.map((s) => (
            <li key={s.key} className="border-t first:border-t-0">
              <Link href={stepPath(slug, s.key)} className="flex items-center gap-2 py-1.5 text-sm hover:underline">
                <span className="min-w-0 flex-1 truncate" title={s.stateLabel ? `${s.displayName} · ${s.stateLabel}` : s.displayName}>
                  {s.displayName}
                  {s.stateLabel ? <span className="text-muted-foreground"> · {s.stateLabel}</span> : null}
                </span>
                <span className="font-semibold tabular-nums">{s.open}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/**
 * Features (SPEC §8 item 7): coverage per platform (checked = any status but Not checked), features not checked yet
 * and the ones with most open issues. Platforms = the filter's one, or all enabled.
 */
export function FeaturesCard({
  slug,
  data,
  platforms,
  featureStats,
  byFeature,
}: {
  slug: string;
  data: ProjectFeaturesData;
  platforms: readonly Platform[];
  /** From the stats service (`computeFeatureStats`), for the same platforms. */
  featureStats: FeatureStats;
  /** `ProjectStats.byFeature` for the same platforms. */
  byFeature: ProjectStats["byFeature"];
}) {
  const features = [...data.features].sort(compareFeatures);
  const featuresHref = `/p/${slug}/features`;
  if (features.length === 0) {
    return (
      <section aria-label="Features" className={card}>
        <h2 className="font-medium">Features</h2>
        <EmptyState
          icon={ListChecksIcon}
          text="No features found yet. Add the integrations and flows to check across screens, or skip this optional stage."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href={featuresHref}>Open Features</Link>
            </Button>
          }
        />
      </section>
    );
  }
  const notCheckedIds = new Set(featureStats.notChecked);
  const notChecked = features.filter((f) => notCheckedIds.has(f.id));
  const withIssues = features
    .map((f) => ({ f, open: byFeature.find((b) => b.featureId === f.id)?.open ?? 0 }))
    .filter((r) => r.open > 0)
    .sort((a, b) => b.open - a.open || a.f.name.localeCompare(b.f.name))
    .slice(0, 5);
  return (
    <section aria-label="Features" className={card} data-testid="features-card">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-medium">Features</h2>
        <Link href={featuresHref} className="text-xs font-medium text-indigo-700 hover:underline">
          Open checklist
        </Link>
      </div>
      <ul className="flex flex-col gap-2">
        {platforms.map((p) => {
          const checked = featureStats.coverage[p]?.checked ?? 0;
          return (
            <li key={p} className="flex flex-col gap-1">
              <span className="flex justify-between text-sm">
                <span>{PLATFORM_LABEL[p]}</span>
                <span className="tabular-nums">
                  {checked} / {features.length} checked
                </span>
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-neutral-100" aria-hidden>
                <span className="block h-full rounded-full bg-teal-500" style={{ width: `${(checked / features.length) * 100}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      {notChecked.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-medium text-neutral-600">Not checked yet · {notChecked.length}</h3>
          <ul className="flex flex-wrap gap-1">
            {notChecked.slice(0, 8).map((f) => (
              <li key={f.id}>
                <Link href={`${featuresHref}?show=not_checked#feature-${f.key}`} className="block rounded-full border px-2 py-0.5 text-xs hover:bg-neutral-50">
                  {f.name}
                </Link>
              </li>
            ))}
            {notChecked.length > 8 ? (
              <li>
                <Link href={`${featuresHref}?show=not_checked`} className="block px-1 py-0.5 text-xs text-indigo-700 hover:underline">
                  +{notChecked.length - 8} more
                </Link>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
      {withIssues.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-xs font-medium text-neutral-600">Most open issues</h3>
          <ul className="flex flex-col text-sm">
            {withIssues.map(({ f, open }) => (
              <li key={f.id}>
                <Link href={dashboardHref(slug, { status: "open", feature: f.key })} className="flex justify-between rounded px-1 py-0.5 hover:bg-neutral-50">
                  <span className="truncate">{f.name}</span>
                  <span className="tabular-nums">{open}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
