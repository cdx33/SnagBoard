import { OutputsActions } from "@/components/dashboard/outputs-actions";
import type { Platform } from "@shared/constants";
import type { DashboardFilters } from "@/lib/dashboard/filters";

/** Outputs (SPEC §8/§9): every export with the filters of the issue list applied, plus the paste dialogs. */
export function OutputsCard({
  slug,
  filters,
  isTeam,
  readOnly = false,
  project,
  claude,
}: {
  slug: string;
  filters: DashboardFilters;
  isTeam: boolean;
  readOnly?: boolean;
  project: { id: string; version: number; platforms: Platform[]; vennStoreKey: string | null; vennCompareStores: string[] };
  claude: { round: number; categories: { key: string; name: string }[]; features: { key: string; name: string }[] };
}) {
  return (
    <section id="outputs" aria-label="Outputs" className="flex scroll-mt-16 flex-col gap-3 rounded-xl border bg-white p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-medium">Outputs</h2>
        <span className="text-muted-foreground text-xs">
          Send to… and the exports use the filters above (platform, status, severity, category, round, source, Jira, assignee). Suggestions are never exported.
        </span>
      </div>
      <OutputsActions slug={slug} filters={filters} isTeam={isTeam} readOnly={readOnly} project={project} claude={claude} />
    </section>
  );
}
