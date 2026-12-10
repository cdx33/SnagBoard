import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { PageShell } from "@/components/app/top-bar";
import { NameChip } from "@/components/app/name-chip";
import { FeaturesView } from "@/components/features/features-view";
import { TopBarJourney } from "@/components/journey/dashboard-journey";
import { JourneyHelpButton } from "@/components/journey/help-button";
import { JourneyActionsProvider } from "@/components/journey/journey-actions";
import { getJourney } from "@/server/journey";
import { ProjectEmpty, ProjectImporting } from "@/components/project/project-importing";
import { getDisplayName } from "@/server/auth/name";
import { getTeam } from "@/server/auth/team";
import { listProjectFeatures } from "@/server/services/features";
import { getProjectBySlug } from "@/server/services/projects";
import { listStepScreens, loadDesignContexts, orderedPlatforms } from "@/server/services/steps";
import { shortLabels } from "@/lib/features/suggest-states";
import type { FeatureScreenInfo } from "@/lib/features/types";

export const metadata: Metadata = { title: "Features" };

/** Project features checklist (SPEC §8.1). */
export default async function FeaturesPage({ params, searchParams }: PageProps<"/p/[slug]/features">) {
  const { slug } = await params;
  const showParam = (await searchParams).show;
  const initialShow = showParam === "not_checked" || showParam === "has_issues" ? showParam : "all";
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  if (project.status === "importing") return <ProjectImporting name={project.name} projectId={project.id} slug={project.slug} copying={project.copiedFrom?.progress !== undefined} />;
  const [data, screens, contexts, team, name] = await Promise.all([
    listProjectFeatures(project),
    listStepScreens(project.id),
    loadDesignContexts(project.id),
    getTeam(),
    getDisplayName(),
  ]);
  if (screens.length === 0) return <ProjectEmpty name={project.name} />;
  const archived = project.status === "archived";
  const journey = await getJourney(project, { isTeam: team && !archived });
  const platforms = orderedPlatforms(project.platforms);
  const screenInfo: FeatureScreenInfo[] = screens.map((s) => ({
    key: s.key,
    displayName: s.displayName,
    thumbUrl: s.thumbUrl,
    thumbW: s.thumbW,
    thumbH: s.thumbH,
    frameW: s.frameW,
    frameH: s.frameH,
    imageUrl: s.imageUrl,
    imageW: s.imageW,
    imageH: s.imageH,
    stateLabel: s.stateLabel,
    labels: shortLabels(contexts.get(s.key)),
    buildShots: Object.fromEntries(platforms.map((p) => [p, s.buildShots[p] ? { url: s.buildShots[p].url, width: s.buildShots[p].width, height: s.buildShots[p].height } : null])),
  }));
  return (
    <JourneyActionsProvider
      slug={slug}
      round={project.currentRound}
      platforms={platforms}
      readOnly={archived}
      current={journey.journey.current}
      features={data.features.map((f) => ({ key: f.key, name: f.name }))}
    >
    <PageShell
      center={<TopBarJourney slug={slug} initial={journey} />}
      right={
        <>
          <JourneyHelpButton />
          <NameChip />
        </>
      }
    >
      <FeaturesView
        slug={slug}
        projectId={project.id}
        projectName={project.name}
        round={project.currentRound}
        platforms={platforms}
        figmaFileKey={project.figmaFileKey}
        screens={screenInfo}
        initial={data}
        isTeam={team && !archived}
        readOnly={archived}
        userName={name}
        initialShow={initialShow}
      />
    </PageShell>
    </JourneyActionsProvider>
  );
}
