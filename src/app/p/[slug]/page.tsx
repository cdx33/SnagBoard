import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { LAST_SCREEN_COOKIE } from "@shared/constants";
import { isProjectSlug } from "@shared/slug";
import { ProjectEmpty, ProjectImporting } from "@/components/project/project-importing";
import { decideEntry } from "@/lib/step/entry";
import { stepPath } from "@/lib/step/types";
import { getProjectBySlug } from "@/server/services/projects";
import { listEntryScreens } from "@/server/services/steps";

export const metadata: Metadata = { title: "Project" };

/**
 * Project entry (SPEC §6 "Where a project opens"). The last screen comes from the `snag_last` cookie,
 * which the step view keeps in step with `localStorage["snag:last:<slug>"]`.
 */
export default async function ProjectEntryPage({ params }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  if (project.status === "importing") return <ProjectImporting name={project.name} projectId={project.id} slug={project.slug} copying={project.copiedFrom?.progress !== undefined} />;

  const decision = decideEntry({
    lastKey: (await cookies()).get(LAST_SCREEN_COOKIE)?.value,
    screens: await listEntryScreens(project),
    firstPassComplete: project.firstPassCompletedAt !== null,
  });
  if (decision.kind === "dashboard") redirect(`/p/${slug}/dashboard`);
  if (decision.kind === "empty") return <ProjectEmpty name={project.name} />;
  redirect(`${stepPath(slug, decision.key)}${decision.resumed ? "?resumed=1" : ""}`);
}
