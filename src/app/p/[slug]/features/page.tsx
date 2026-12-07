import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { PageShell } from "@/components/app/top-bar";
import { NameChip } from "@/components/app/name-chip";
import { FeaturesView } from "@/components/features/features-view";
import { ProjectEmpty, ProjectImporting } from "@/components/project/project-importing";
import { getDisplayName } from "@/server/auth/name";
import { getTeam } from "@/server/auth/team";
import { listProjectFeatures } from "@/server/services/features";
import { getProjectBySlug } from "@/server/services/projects";
import { listStepScreens, orderedPlatforms } from "@/server/services/steps";

export const metadata: Metadata = { title: "Features" };

/** Project features checklist (SPEC §8.1). */
export default async function FeaturesPage({ params, searchParams }: PageProps<"/p/[slug]/features">) {
  const { slug } = await params;
  const showParam = (await searchParams).show;
  const initialShow = showParam === "not_checked" || showParam === "has_issues" ? showParam : "all";
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  if (project.status === "importing") return <ProjectImporting name={project.name} projectId={project.id} />;
  const [data, screens, team, name] = await Promise.all([listProjectFeatures(project), listStepScreens(project.id), getTeam(), getDisplayName()]);
  if (screens.length === 0) return <ProjectEmpty name={project.name} />;
  const archived = project.status === "archived";
  return (
    <PageShell right={<NameChip />}>
      <FeaturesView
        slug={slug}
        projectId={project.id}
        projectName={project.name}
        round={project.currentRound}
        platforms={orderedPlatforms(project.platforms)}
        figmaFileKey={project.figmaFileKey}
        screens={screens.map((s) => ({ key: s.key, displayName: s.displayName, thumbUrl: s.thumbUrl, frameW: s.frameW, frameH: s.frameH }))}
        initial={data}
        isTeam={team && !archived}
        readOnly={archived}
        userName={name}
        initialShow={initialShow}
      />
    </PageShell>
  );
}
