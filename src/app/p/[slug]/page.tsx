import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { PageShell } from "@/components/app/top-bar";
import { getProjectBySlug } from "@/server/services/projects";

export const metadata: Metadata = { title: "Project" };

/** Project entry. B04 replaces this with the "where a project opens" logic (SPEC §6). */
export default async function ProjectPage({ params }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  return (
    <PageShell>
      <h1 className="text-xl font-semibold">{project.name}</h1>
      <p className="text-muted-foreground mt-2">
        {project.status === "importing" ? "This project is still importing." : "Screens will appear here soon."}
      </p>
    </PageShell>
  );
}
