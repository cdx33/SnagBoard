import { FolderOpenIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { LockButton } from "@/components/app/lock-button";
import { NameChip } from "@/components/app/name-chip";
import { PageShell } from "@/components/app/top-bar";
import { UnlockForm } from "@/components/app/unlock-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getTeam } from "@/server/auth/team";
import { listProjects, type ProjectListItem } from "@/server/services/projects";

export default async function HomePage() {
  const team = await getTeam();
  if (!team) return <VisitorHome />;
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
        <Button asChild>
          <Link href="/import">
            <PlusIcon /> New project
          </Link>
        </Button>
      </div>
      {projects.length === 0 ? <EmptyProjects /> : <ProjectList projects={projects} />}
    </PageShell>
  );
}

function VisitorHome() {
  return (
    <PageShell right={<NameChip />}>
      <div className="mx-auto mt-16 flex max-w-sm flex-col gap-6">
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
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-white p-12 text-center">
      <FolderOpenIcon className="text-muted-foreground size-8" aria-hidden />
      <p className="font-medium">No projects yet</p>
      <p className="text-muted-foreground max-w-sm">
        Make a design package from a Figma link, then import it with New project.
      </p>
    </div>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function ProjectList({ projects }: { projects: ProjectListItem[] }) {
  return (
    <ul className="divide-y rounded-xl border bg-white">
      {projects.map((p) => (
        <li key={p.id}>
          <Link href={`/p/${p.slug}`} className="flex items-center gap-3 px-4 py-3 hover:bg-neutral-50">
            <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
            {p.status === "importing" ? <Badge variant="outline">Import incomplete</Badge> : null}
            {p.status === "archived" ? <Badge variant="secondary">Archived</Badge> : null}
            <span className="text-muted-foreground text-sm">Round {p.currentRound}</span>
            <span className="text-muted-foreground w-28 text-right text-sm">{dateFormat.format(p.updatedAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
