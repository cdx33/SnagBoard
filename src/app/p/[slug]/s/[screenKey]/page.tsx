import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { ProjectEmpty, ProjectImporting } from "@/components/project/project-importing";
import { ScreenNotFound } from "@/components/step/screen-not-found";
import { StepView } from "@/components/step/step-view";
import { stepPath } from "@/lib/step/types";
import { getTeam } from "@/server/auth/team";
import { getProjectBySlug } from "@/server/services/projects";
import { listScreenIssues } from "@/server/services/issues";
import { getStepData } from "@/server/services/steps";

export async function generateMetadata({ params }: PageProps<"/p/[slug]/s/[screenKey]">): Promise<Metadata> {
  const { slug } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  return { title: project?.name ?? "Project" };
}

/** A step (SPEC §6.1). Server-renders the real screen; the client takes over navigation. */
export default async function StepPage({ params, searchParams }: PageProps<"/p/[slug]/s/[screenKey]">) {
  const { slug, screenKey } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  if (project.status === "importing") return <ProjectImporting name={project.name} projectId={project.id} slug={project.slug} copying={project.copiedFrom?.progress !== undefined} />;

  const [data, issues, isTeam] = await Promise.all([getStepData(project), listScreenIssues(project, screenKey), getTeam()]);
  if (data.screens.length === 0) return <ProjectEmpty name={project.name} />;
  if (!data.screens.some((s) => s.key === screenKey) && !data.hidden.some((s) => s.key === screenKey)) {
    return <ScreenNotFound projectName={project.name} firstHref={stepPath(slug, data.screens[0]!.key)} dashboardHref={`/p/${slug}/dashboard`} />;
  }
  const query = await searchParams;
  const resumed = query.resumed === "1";
  const issueParam = typeof query.issue === "string" && /^\d{1,9}$/.test(query.issue) ? Number(query.issue) : null;
  return <StepView initial={data} initialIssues={{ screenKey, issues, open: issueParam }} resumed={resumed} isTeam={isTeam} />;
}
