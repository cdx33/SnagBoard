import { cn } from "cn";
import Link from "next/link";
import { ISSUE_TYPE_LABEL, ISSUE_TYPES, SEVERITIES } from "@shared/constants";
import { SEVERITY_CHIP } from "@/components/issues/issue-styles";
import { dashboardHref } from "@/lib/dashboard/filters";
import type { ProjectStats } from "@/lib/stats-types";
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
        <p className="text-muted-foreground text-sm">No open issues. Nice.</p>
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
