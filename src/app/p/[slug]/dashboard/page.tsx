import type { Metadata } from "next";
import { ListChecksIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { PageShell } from "@/components/app/top-bar";
import { PreciseTargetingBanner } from "@/components/step/precise-targeting-banner";
import { CategoryCard, FeaturesCard, SeverityCard, TopScreensCard, TypeCard } from "@/components/dashboard/breakdowns";
import { AutoRefresh } from "@/components/dashboard/auto-refresh";
import { ExportClaudeButton } from "@/components/claude/export-claude-button";
import { FirstPassCard } from "@/components/dashboard/first-pass-card";
import { HiddenScreensCard } from "@/components/dashboard/hidden-screens-card";
import { IssueFilters } from "@/components/dashboard/issue-filters";
import { IssueTable, type IssueRowInfo } from "@/components/dashboard/issue-table";
import { OutputsCard } from "@/components/dashboard/outputs-card";
import { RoundCard } from "@/components/dashboard/round-card";
import { StatTiles } from "@/components/dashboard/stat-tiles";
import { SuggestedGroups } from "@/components/dashboard/suggested-groups";
import { LinkPending } from "@/components/app/link-pending";
import { PendingContent, PendingRegion } from "@/components/dashboard/pending-region";
import { ActivityCard } from "@/components/dashboard/activity-card";
import { TopBarJourney } from "@/components/journey/dashboard-journey";
import { JourneyHelpButton } from "@/components/journey/help-button";
import { JourneyActionsProvider } from "@/components/journey/journey-actions";
import { JourneyCard } from "@/components/journey/journey-card";
import { ProjectMenu } from "@/components/project/project-menu";
import { copyMarkerText } from "@/lib/duplicate/schemas";
import { ProjectEmpty, ProjectImporting } from "@/components/project/project-importing";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { applyDashboardFilters, DEFAULT_FILTERS, filtersToSearch, hasActiveFilters, parseDashboardFilters, toApiQuery } from "@/lib/dashboard/filters";
import { decideEntry } from "@/lib/step/entry";
import { stepPath } from "@/lib/step/types";
import { getTeam } from "@/server/auth/team";
import { getJourney } from "@/server/journey";
import { listProjectActivity } from "@/server/activity";
import { groupActivity } from "@/lib/activity/group";
import { listProjectFeatures } from "@/server/services/features";
import { countAutoDataIssues, listIssues } from "@/server/services/issues";
import { getProjectBySlug } from "@/server/services/projects";
import { listHiddenScreens } from "@/server/services/screen-duplicates";
import { backfillLater } from "@/server/visual-facts";
import { projectRevision } from "@/server/revision";
import { listAssignees } from "@/server/services/issues";
import { listStepScreens } from "@/server/services/steps";
import { computeFeatureStats, loadStatsRows, statsFromRows, statsPlatforms } from "@/server/stats";

export const metadata: Metadata = { title: "Dashboard" };

/** Dashboard (SPEC §8): locked behind the first pass, then numbers, round card, breakdowns, issue list, outputs. */
export default async function DashboardPage({ params, searchParams }: PageProps<"/p/[slug]/dashboard">) {
  const { slug } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  if (project.status === "importing") return <ProjectImporting name={project.name} projectId={project.id} slug={project.slug} copying={project.copiedFrom?.progress !== undefined} />;
  // Visual facts backfill (SPEC §9.4): a few missing ones per visit, after the page is sent.
  backfillLater(project.id);

  const sp = await searchParams;
  const filters = parseDashboardFilters(sp);
  const [rows, issues, team, revision, assignees, featureData, stepScreens, autoDataCount, hiddenScreens] = await Promise.all([
    loadStatsRows(project),
    listIssues(project, toApiQuery(filters)),
    getTeam(),
    projectRevision(project),
    listAssignees(project.id),
    listProjectFeatures(project),
    listStepScreens(project.id),
    countAutoDataIssues(project),
    listHiddenScreens(project.id),
  ]);
  if (rows.screens.length === 0) return <ProjectEmpty name={project.name} />;
  // Archived = read-only (B08): no write controls for anyone; views and exports still work.
  const archived = project.status === "archived";
  const isTeam = team && !archived;
  const [journey, recent] = await Promise.all([getJourney(project, { isTeam, rows }), listProjectActivity(project.id, { limit: 20 })]);
  const activity = groupActivity(slug, recent.list);
  const platforms = statsPlatforms(project);
  // A platform filter narrows every number on the page (SPEC §8); the first-pass card always shows all platforms.
  const stats = statsFromRows(project, rows, filters.platform);
  const allStats = filters.platform ? statsFromRows(project, rows) : stats;

  // B16: some screens come from a package without the element tree (older packages, or never detected).
  const detection = project.featureDetection;
  const oldPackage = !detection || (detection.screensWithTree ?? 0) < detection.screens;
  const firstPassDone = project.firstPassCompletedAt !== null;
  const target = decideEntry({
    lastKey: null,
    screens: rows.screens.map((s) => ({ key: s.key, reviewed: platforms.every((p) => s.reviewed[p]) })),
    firstPassComplete: false,
  });
  const continueHref = target.kind === "screen" ? stepPath(slug, target.key) : null;

  const categoryById = new Map(rows.categories.map((c) => [c.id, c.name]));
  const info: Record<string, IssueRowInfo> = Object.fromEntries(
    stepScreens.map((s) => [
      s.key,
      {
        screenName: s.displayName,
        stateLabel: s.stateLabel,
        categoryName: categoryById.get(s.categoryId) ?? "",
        images: {
          key: s.key,
          displayName: s.displayName,
          stateLabel: s.stateLabel,
          thumbUrl: s.thumbUrl,
          thumbW: s.thumbW,
          thumbH: s.thumbH,
          frameW: s.frameW,
          frameH: s.frameH,
          imageUrl: s.imageUrl,
          imageW: s.imageW,
          imageH: s.imageH,
          buildShots: Object.fromEntries(platforms.map((p) => [p, s.buildShots[p] ? { url: s.buildShots[p].url, width: s.buildShots[p].width, height: s.buildShots[p].height } : null])),
        },
      },
    ]),
  );
  const shown = applyDashboardFilters(issues, filters, project.currentRound, platforms, (i) => info[i.screenKey]);

  const onlySuggested =
    filters.status === "suggested" &&
    !filters.severity &&
    !filters.type &&
    !filters.category &&
    !filters.round &&
    !filters.source &&
    filters.hasJira === null &&
    !filters.platform &&
    !filters.assignee &&
    !filters.feature &&
    !filters.group &&
    !filters.triage &&
    !filters.q;
  const emptyText = hasActiveFilters(filters) ? (
    onlySuggested ? (
      "No suggestions waiting. Use “Paste from Claude” under Outputs to add some."
    ) : (
      "No issues match these filters. Clear a filter to see more."
    )
  ) : (
    <>
      No open issues yet.{" "}
      {continueHref ? (
        <Link href={continueHref} className="font-medium text-indigo-700 underline-offset-2 hover:underline">
          Open a screen
        </Link>
      ) : (
        "Open a screen"
      )}{" "}
      and click on the design to add one.
    </>
  );

  const claude = {
    round: project.currentRound,
    categories: rows.categories.map((c) => ({ key: c.key, name: c.name })),
    features: [...featureData.features].sort((a, b) => a.name.localeCompare(b.name)).map((f) => ({ key: f.key, name: f.name })),
  };

  return (
    <JourneyActionsProvider
      slug={slug}
      round={project.currentRound}
      platforms={platforms}
      readOnly={archived}
      current={journey.journey.current}
      openCount={allStats.counts.open}
      unreviewed={allStats.screens.total - allStats.screens.complete}
      categories={claude.categories}
      features={claude.features}
      setupOpen={sp.setup === "claude"}
    >
    <PageShell center={<TopBarJourney slug={slug} initial={journey} dashboard />}>
      <AutoRefresh slug={slug} revision={revision} />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 truncate text-xl font-semibold" title={project.name}>
          {project.name}
        </h1>
        {archived ? <Badge variant="secondary">Archived</Badge> : null}
        {project.copiedFrom ? (
          <Badge variant="outline" data-testid="copy-marker">
            {copyMarkerText(project.copiedFrom)}
          </Badge>
        ) : null}
        <span className="text-muted-foreground text-sm">Dashboard · Round {project.currentRound}</span>
        <span className="ml-auto" />
        <JourneyHelpButton />
        <ExportClaudeButton slug={slug} platforms={platforms} {...claude} testId="export-claude-header" />
        <Button asChild variant="outline" size="sm">
          <Link href={`/p/${slug}/features`}>
            <ListChecksIcon /> Features
          </Link>
        </Button>
        {firstPassDone && continueHref ? (
          <Button asChild variant="outline" size="sm">
            <Link href={continueHref}>
              <LinkPending /> Open the screens
            </Link>
          </Button>
        ) : null}
        {team ? <ProjectMenu project={{ id: project.id, name: project.name }} /> : null}
      </div>
      {oldPackage ? (
        <PreciseTargetingBanner
          slug={slug}
          refresh={isTeam ? { projectId: project.id, figmaFileKey: project.figmaFileKey, screenKeys: stepScreens.map((s) => s.key) } : null}
          className="mb-6 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-950"
        />
      ) : null}
      {archived ? (
        <p role="note" className="mb-6 rounded-lg border bg-neutral-100 px-4 py-2 text-sm text-neutral-700">
          This project is archived, so it is read-only: you can look around and download exports. Ask your team to restore it to
          make changes.
        </p>
      ) : null}

      <div className="flex flex-col gap-6">
        <JourneyCard data={journey} slug={slug} />
        {firstPassDone ? null : (
          <FirstPassCard
            slug={slug}
            reviewed={allStats.screens.reviewed}
            platforms={platforms}
            total={allStats.screens.total}
            complete={allStats.screens.complete}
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
            <StatTiles
              slug={slug}
              counts={stats.counts}
              byPlatform={stats.byPlatform}
              platforms={stats.platforms}
              round={project.currentRound}
              base={filters.platform ? { platform: filters.platform } : {}}
            />
            <div className="grid gap-4 lg:grid-cols-2">
              <RoundCard
                slug={slug}
                round={project.currentRound}
                platforms={stats.platforms}
                recheck={stats.recheck}
                openCount={allStats.counts.open}
                isTeam={isTeam && firstPassDone}
                readOnly={archived}
              />
              <div className="flex flex-col gap-4">
                <SeverityCard slug={slug} bySeverity={stats.bySeverity} />
                <TypeCard slug={slug} byType={stats.byType} />
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <CategoryCard slug={slug} rows={stats.byCategory} />
              <TopScreensCard
                slug={slug}
                rows={stats.topScreens.slice(0, 8)}
                images={Object.fromEntries(stats.topScreens.slice(0, 8).map((s) => [s.key, info[s.key]?.images]))}
              />
              <FeaturesCard
                slug={slug}
                data={featureData}
                platforms={stats.platforms}
                featureStats={computeFeatureStats(featureData.features, stats.platforms)}
                byFeature={stats.byFeature}
              />
            </div>
            <section id="issues" aria-label="Issue list" className="flex scroll-mt-16 flex-col gap-3">
              <div className="flex items-center gap-2">
                <h2 className="font-medium">Issues</h2>
                <ExportClaudeButton slug={slug} platforms={platforms} filters={filters} {...claude} variant="ghost" label="Export these for Claude" testId="export-claude-list" />
              </div>
              {autoDataCount > 0 && filters.triage !== "auto" ? (
                <p className="text-sm text-amber-800 dark:text-amber-300" data-testid="auto-data-count">
                  {autoDataCount === 1 ? "1 issue has" : `${autoDataCount} issues have`} unconfirmed auto data ·{" "}
                  <Link className="underline underline-offset-2" href={`/p/${slug}/dashboard${filtersToSearch({ ...DEFAULT_FILTERS, status: "all", triage: "auto" })}#issues`}>
                    Review
                  </Link>
                </p>
              ) : null}
              <PendingRegion className="flex flex-col gap-3">
                <IssueFilters
                  filters={filters}
                  categories={rows.categories.filter((c) => stats.byCategory.some((b) => b.key === c.key))}
                  round={project.currentRound}
                  platforms={platforms}
                  assignees={assignees}
                  features={claude.features}
                />
                <PendingContent>
                  {filters.status === "suggested" && shown.length > 0 ? (
                    <SuggestedGroups slug={slug} issues={shown} info={info} isTeam={isTeam} platforms={platforms} screenOrder={rows.screens.map((s) => s.key)} />
                  ) : (
                    <IssueTable
                      slug={slug}
                      issues={shown}
                      info={info}
                      empty={emptyText}
                      platforms={platforms}
                      platform={filters.platform}
                      selectable={firstPassDone}
                      readOnly={archived}
                    />
                  )}
                </PendingContent>
              </PendingRegion>
            </section>
            <OutputsCard
              slug={slug}
              filters={filters}
              isTeam={isTeam}
              readOnly={archived}
              project={{ id: project.id, version: project.version, platforms, vennStoreKey: project.vennStoreKey, vennCompareStores: project.vennCompareStores }}
              claude={claude}
            />
          </div>
        </div>

        {/* Hidden duplicates are marked during the first pass too, so this card is never greyed (SPEC §8 item 9). */}
        {hiddenScreens.length > 0 ? <HiddenScreensCard slug={slug} screens={hiddenScreens} readOnly={archived} /> : null}

        {/* Activity is useful from the first comment on, so it is never greyed. */}
        <ActivityCard slug={slug} groups={activity} />

        {firstPassDone ? (
          <FirstPassCard
            slug={slug}
            reviewed={allStats.screens.reviewed}
            platforms={platforms}
            total={allStats.screens.total}
            complete={allStats.screens.complete}
            done
            continueHref={continueHref}
            isTeam={false}
          />
        ) : null}
      </div>
    </PageShell>
    </JourneyActionsProvider>
  );
}
