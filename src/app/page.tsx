import { FolderOpenIcon, ListChecksIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/app/empty-state";
import { LockButton } from "@/components/app/lock-button";
import { NameChip } from "@/components/app/name-chip";
import { PageShell } from "@/components/app/top-bar";
import { UnlockForm } from "@/components/app/unlock-form";
import { GettingStarted } from "@/components/guide/getting-started";
import { ProjectCard, type ProjectCardData } from "@/components/projects/project-card";
import { Button } from "@/components/ui/button";
import { getTeam } from "@/server/auth/team";
import { listProjects, type ProjectListItem } from "@/server/services/projects";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const guideParam = (await searchParams).guide;
  const guide = typeof guideParam === "string" ? guideParam : null;
  const team = await getTeam();
  if (!team) return <VisitorHome guide={guide} />;
  const projects = await listProjects();
  return (
    <PageShell
      right={
        <>
          <NameChip />
          <LockButton />
        </>
      }
    >
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Projects</h1>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/catalogue">
              <ListChecksIcon /> Feature catalogue
            </Link>
          </Button>
          <Button asChild>
            <Link href="/import">
              <PlusIcon /> New project
            </Link>
          </Button>
        </div>
      </div>
      <div className="mb-8">
        <GettingStarted
          isTeam
          collapsible
          initial={guide}
          projects={projects.filter((p) => p.status === "ready").map((p) => ({ slug: p.slug, name: p.name }))}
        />
      </div>
      {projects.length === 0 ? <EmptyProjects /> : <ProjectList projects={projects} />}
    </PageShell>
  );
}

function VisitorHome({ guide }: { guide: string | null }) {
  return (
    <PageShell right={<NameChip />}>
      <div className="mx-auto mt-8 max-w-3xl">
        <GettingStarted isTeam={false} initial={guide} />
      </div>
      <div className="mx-auto mt-10 flex max-w-sm flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold">Ask your team for a project link</h1>
          <p className="text-muted-foreground">
            Projects are opened with their own link. If you&apos;re on the team, unlock with the team passcode to see
            all projects.
          </p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <UnlockForm />
        </div>
      </div>
    </PageShell>
  );
}

function EmptyProjects() {
  return (
    <EmptyState
      size="lg"
      icon={FolderOpenIcon}
      title="No projects yet"
      text="Make a design package from a Figma link, then import it."
      action={
        <Button asChild variant="outline">
          <Link href="/import">Import a package</Link>
        </Button>
      }
    />
  );
}

function ProjectList({ projects }: { projects: ProjectListItem[] }) {
  const toCard = (p: ProjectListItem): ProjectCardData => ({
    id: p.id,
    slug: p.slug,
    name: p.name,
    status: p.status,
    version: p.version,
    createdAt: p.createdAt.toISOString(),
    screenCount: p.screenCount,
    openIssueCount: p.openIssueCount,
    copiedFrom: p.copiedFrom,
  });
  const active = projects.filter((p) => p.status !== "archived");
  const archived = projects.filter((p) => p.status === "archived");
  return (
    <div className="flex flex-col gap-8">
      {active.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {active.map((p) => (
            <ProjectCard key={p.id} project={toCard(p)} />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={FolderOpenIcon}
          text="All projects are archived. Start a new one to keep snagging."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/import">New project</Link>
            </Button>
          }
        />
      )}
      {archived.length > 0 ? (
        <section aria-labelledby="archived-heading" className="flex flex-col gap-3">
          <h2 id="archived-heading" className="text-muted-foreground font-medium">
            Archived
          </h2>
          <ul className="grid grid-cols-1 gap-3 opacity-80 sm:grid-cols-2 lg:grid-cols-3">
            {archived.map((p) => (
              <ProjectCard key={p.id} project={toCard(p)} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
