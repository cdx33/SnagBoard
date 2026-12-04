import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { PageShell } from "@/components/app/top-bar";
import { CategoryCard, SeverityCard, TopScreensCard } from "@/components/dashboard/breakdowns";
import { AutoRefresh } from "@/components/dashboard/auto-refresh";
import { FirstPassCard } from "@/components/dashboard/first-pass-card";
import { IssueFilters } from "@/components/dashboard/issue-filters";
import { IssueTable } from "@/components/dashboard/issue-table";
import { OutputsCard } from "@/components/dashboard/outputs-card";
import { RoundCard } from "@/components/dashboard/round-card";
import { StatTiles } from "@/components/dashboard/stat-tiles";
import { SuggestedGroups } from "@/components/dashboard/suggested-groups";
import { ProjectImporting } from "@/components/project/project-importing";
import { Button } from "@/components/ui/button";
import { applyDashboardFilters, hasActiveFilters, parseDashboardFilters, toApiQuery } from "@/lib/dashboard/filters";
import { decideEntry } from "@/lib/step/entry";
import { stepPath } from "@/lib/step/types";
import { getTeam } from "@/server/auth/team";
import { listIssues } from "@/server/services/issues";
import { getProjectBySlug } from "@/server/services/projects";
import { computeStats, loadStatsRows } from "@/server/stats";

export const metadata: Metadata = { title: "Dashboard" };

/** Dashboard (SPEC §8): locked behind the first pass, then numbers, round card, breakdowns, issue list, outputs. */
export default async function DashboardPage({ params, searchParams }: PageProps<"/p/[slug]/dashboard">) {
  const { slug } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  if (project.status === "importing") return <ProjectImporting name={project.name} projectId={project.id} />;

  const filters = parseDashboardFilters(await searchParams);
  const [rows, issues, isTeam] = await Promise.all([loadStatsRows(project), listIssues(project, toApiQuery(filters)), getTeam()]);
  const stats = computeStats({
    round: project.currentRound,
    categories: rows.categories,
    screens: rows.screens,
    issues: rows.issues,
    resolvedThisRoundIds: rows.resolvedThisRoundIds,
  });

  const firstPassDone = project.firstPassCompletedAt !== null;
  const target = decideEntry({
    lastKey: null,
    screens: rows.screens.map((s) => ({ key: s.key, reviewed: s.reviewed })),
    firstPassComplete: false,
  });
  const continueHref = target.kind === "screen" ? stepPath(slug, target.key) : null;

  const screenByKey = new Map(rows.screens.map((s) => [s.key, s]));
  const categoryById = new Map(rows.categories.map((c) => [c.id, c.name]));
  const info = (i: { screenKey: string }) => {
    const s = screenByKey.get(i.screenKey);
    return s ? { screenName: s.displayName, stateLabel: s.stateLabel, categoryName: categoryById.get(s.categoryId) ?? "" } : undefined;
  };
  const shown = applyDashboardFilters(issues, filters, project.currentRound, (i) => {
    const s = info(i);
    return s ? { screenName: s.screenName, stateLabel: s.stateLabel } : undefined;
  });

  return (
    <PageShell>
      <AutoRefresh />
      <div className="mb-6 flex flex-wrap items-baseline gap-3">
        <h1 className="text-xl font-semibold">{project.name}</h1>
        <span className="text-muted-foreground text-sm">Dashboard · Round {project.currentRound}</span>
        {firstPassDone && continueHref ? (
          <Button asChild variant="outline" size="sm" className="ml-auto">
            <Link href={continueHref}>Open the screens</Link>
          </Button>
        ) : null}
      </div>

      <div className="flex flex-col gap-6">
        {firstPassDone ? null : (
          <FirstPassCard
            slug={slug}
            reviewed={stats.screens.reviewed}
            total={stats.screens.total}
            done={false}
            continueHref={continueHref}
            isTeam={isTeam}
          />
        )}

        {/* Before the first pass everything below is visible but greyed and not clickable (SPEC §8). */}
        <div className="relative flex flex-col gap-6">
          {firstPassDone ? null : (
            <p role="status" className="text-muted-foreground -mb-3 text-sm font-medium">
              Unlocks after the first pass
            </p>
          )}
          <div inert={!firstPassDone} aria-hidden={!firstPassDone || undefined} className={firstPassDone ? "flex flex-col gap-6" : "pointer-events-none flex flex-col gap-6 opacity-45 select-none"}>
            <StatTiles slug={slug} counts={stats.counts} round={project.currentRound} />
            <div className="grid gap-4 lg:grid-cols-2">
              <RoundCard slug={slug} recheck={stats.recheck} openCount={stats.counts.open} isTeam={isTeam && firstPassDone} />
              <SeverityCard slug={slug} bySeverity={stats.bySeverity} />
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <CategoryCard slug={slug} rows={stats.byCategory} />
              <TopScreensCard slug={slug} rows={stats.topScreens} />
            </div>
            <section id="issues" aria-label="Issue list" className="flex scroll-mt-16 flex-col gap-3">
              <h2 className="font-medium">Issues</h2>
              <IssueFilters filters={filters} categories={rows.categories.filter((c) => stats.byCategory.some((b) => b.key === c.key))} round={project.currentRound} />
              {filters.status === "suggested" && shown.length > 0 ? (
                <SuggestedGroups slug={slug} issues={shown} info={info} isTeam={isTeam} screenOrder={rows.screens.map((s) => s.key)} />
              ) : (
                <IssueTable
                  slug={slug}
                  issues={shown}
                  info={info}
                  empty={
                    hasActiveFilters(filters)
                      ? filters.status === "suggested" && !filters.severity && !filters.category && !filters.round && !filters.source && filters.hasJira === null && !filters.group && !filters.q
                        ? "No suggestions waiting. Use “Paste Claude suggestions” under Outputs to add some."
                        : "No issues match these filters."
                      : "No open issues yet. Click a screen to add one."
                  }
                />
              )}
            </section>
            <OutputsCard slug={slug} filters={filters} isTeam={isTeam} />
          </div>
        </div>

        {firstPassDone ? (
          <FirstPassCard
            slug={slug}
            reviewed={stats.screens.reviewed}
            total={stats.screens.total}
            done
            continueHref={continueHref}
            isTeam={false}
          />
        ) : null}
      </div>
    </PageShell>
  );
}
