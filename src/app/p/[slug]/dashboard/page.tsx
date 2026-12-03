import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { PageShell } from "@/components/app/top-bar";
import { ProjectImporting } from "@/components/project/project-importing";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { decideEntry } from "@/lib/step/entry";
import { stepPath } from "@/lib/step/types";
import { getProjectBySlug } from "@/server/services/projects";
import { listEntryScreens } from "@/server/services/steps";

export const metadata: Metadata = { title: "Dashboard" };

/** Dashboard (SPEC §8). For now only the first-pass card; the full dashboard comes with B06. */
export default async function DashboardPage({ params }: PageProps<"/p/[slug]/dashboard">) {
  const { slug } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();
  if (project.status === "importing") return <ProjectImporting name={project.name} projectId={project.id} />;

  const list = await listEntryScreens(project.id);
  const reviewed = list.filter((s) => s.reviewed).length;
  const firstPassDone = project.firstPassCompletedAt !== null;
  const target = decideEntry({ lastKey: null, screens: list, firstPassComplete: false });
  const continueHref = target.kind === "screen" ? stepPath(slug, target.key) : null;

  return (
    <PageShell>
      <div className="mb-6 flex flex-wrap items-baseline gap-3">
        <h1 className="text-xl font-semibold">{project.name}</h1>
        <span className="text-muted-foreground text-sm">Dashboard · Round {project.currentRound}</span>
      </div>
      <section aria-label="First pass" className="flex max-w-xl flex-col gap-3 rounded-xl border bg-white p-5">
        <h2 className="font-medium">
          {firstPassDone ? "First pass complete" : "First pass"}: {reviewed} / {list.length} screens reviewed
        </h2>
        <Progress value={list.length ? (reviewed / list.length) * 100 : 0} aria-label="Screens reviewed" />
        <p className="text-muted-foreground text-sm">
          {firstPassDone
            ? "Issue counts, rounds and exports will show here."
            : "Walk through every screen and mark it reviewed. Issue counts, rounds and exports unlock after the first pass."}
        </p>
        {continueHref ? (
          <Button asChild className="w-fit">
            <Link href={continueHref}>{firstPassDone ? "Open the screens" : "Continue reviewing"}</Link>
          </Button>
        ) : null}
      </section>
    </PageShell>
  );
}
