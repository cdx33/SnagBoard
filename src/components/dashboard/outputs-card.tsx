import { OutputsActions } from "@/components/dashboard/outputs-actions";
import type { DashboardFilters } from "@/lib/dashboard/filters";

/** Outputs (SPEC §8/§9): every export with the filters of the issue list applied, plus the paste dialogs. */
export function OutputsCard({
  slug,
  filters,
  isTeam,
  readOnly = false,
}: {
  slug: string;
  filters: DashboardFilters;
  isTeam: boolean;
  readOnly?: boolean;
}) {
  return (
    <section id="outputs" aria-label="Outputs" className="flex scroll-mt-16 flex-col gap-3 rounded-xl border bg-white p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-medium">Outputs</h2>
        <span className="text-muted-foreground text-xs">
          Exports use the filters above (status, severity, category, round, source, Jira). Suggestions are never exported.
        </span>
      </div>
      <OutputsActions slug={slug} filters={filters} isTeam={isTeam} readOnly={readOnly} />
    </section>
  );
}
