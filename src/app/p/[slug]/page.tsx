import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isProjectSlug } from "@shared/slug";
import { PageShell } from "@/components/app/top-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import { getTeam } from "@/server/auth/team";
import { getProjectBySlug, listProjectScreens } from "@/server/services/projects";

export const metadata: Metadata = { title: "Project" };

/** Project entry. Until B04's step view: a plain list of the imported screens. */
export default async function ProjectPage({ params }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const project = isProjectSlug(slug) ? await getProjectBySlug(slug) : null;
  if (!project) notFound();

  if (project.status === "importing") {
    const team = await getTeam();
    return (
      <PageShell>
        <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
          <h1 className="text-xl font-semibold">{project.name}</h1>
          <p className="text-muted-foreground">This project is still importing. Try again in a few minutes.</p>
          {team ? (
            <Button asChild>
              <Link href={`/import?resume=${project.id}`}>Resume import</Link>
            </Button>
          ) : null}
        </div>
      </PageShell>
    );
  }

  const categories = await listProjectScreens(project.id);
  const total = categories.reduce((n, c) => n + c.screens.length, 0);

  return (
    <PageShell>
      <div className="mb-6 flex flex-wrap items-baseline gap-3">
        <h1 className="text-xl font-semibold">{project.name}</h1>
        <span className="text-muted-foreground text-sm">{plural(total, "screen")}</span>
        {project.status === "archived" ? <Badge variant="secondary">Archived</Badge> : null}
      </div>
      <div className="flex flex-col gap-8">
        {categories.map((c) => (
          <section key={c.id} aria-labelledby={`cat-${c.id}`} className="flex flex-col gap-3">
            <h2 id={`cat-${c.id}`} className="font-medium">
              {c.name} <span className="text-muted-foreground text-sm font-normal">· {c.screens.length}</span>
            </h2>
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
              {c.screens.map((s) => (
                <li key={s.id} className="flex flex-col gap-1.5">
                  <div className="overflow-hidden rounded-lg border bg-white" style={{ aspectRatio: "1 / 1.6" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- Blob URL, explicit size */}
                    <img src={s.thumbUrl} alt="" width={s.thumbW} height={s.thumbH} loading="lazy" className="block h-auto w-full" />
                  </div>
                  <p className="truncate text-sm" title={s.displayName}>
                    {s.displayName}
                  </p>
                  <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                    <span>Step {s.position}</span>
                    {s.stateLabel ? <span>· {s.stateLabel}</span> : null}
                    {s.variantKind ? <Badge variant="outline">{s.variantKind === "phone" ? "Phone" : "Full"}</Badge> : null}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </PageShell>
  );
}
