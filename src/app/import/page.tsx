import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { ImportWizard } from "@/components/import/import-wizard";
import { PageShell } from "@/components/app/top-bar";
import { UnlockForm } from "@/components/app/unlock-form";
import { Button } from "@/components/ui/button";
import { getTeam } from "@/server/auth/team";
import { getProjectById } from "@/server/services/projects";

export const metadata: Metadata = { title: "New project" };

const packageIdSchema = z.string().regex(/^pkg_[A-Za-z0-9]+$/);

export default async function ImportPage({ searchParams }: PageProps<"/import">) {
  if (!(await getTeam())) {
    return (
      <PageShell>
        <div className="mx-auto mt-16 flex max-w-sm flex-col gap-4">
          <h1 className="text-xl font-semibold">Team only</h1>
          <p className="text-muted-foreground">Unlock with the team passcode to import a design package.</p>
          <div className="rounded-xl border bg-white p-4">
            <UnlockForm />
          </div>
        </div>
      </PageShell>
    );
  }

  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const inboxParam = one(params.inbox);
  const initialInbox = inboxParam && packageIdSchema.safeParse(inboxParam).success ? inboxParam : null;

  const resumeId = one(params.resume);
  let resume: { projectId: string; name: string; packageId: string } | null = null;
  if (resumeId) {
    const project = z.uuid().safeParse(resumeId).success ? await getProjectById(resumeId) : null;
    if (!project) return <Message title="Import not found" body="This import no longer exists. Start a new project instead." />;
    if (project.copiedFrom?.progress) {
      return <Message title="This project is a copy" body={`“${project.name}” is still copying its images.`} href={`/p/${project.slug}`} cta="Open it to resume" />;
    }
    if (project.status !== "importing") {
      return (
        <Message title="This import is finished" body={`“${project.name}” is ready.`} href={`/p/${project.slug}`} cta="Open project" />
      );
    }
    resume = { projectId: project.id, name: project.name, packageId: project.packageId };
  }

  return (
    <PageShell>
      <ImportWizard initialInbox={initialInbox} resume={resume} demo={one(params.demo) === "1"} />
    </PageShell>
  );
}

function Message({ title, body, href = "/", cta = "Back to projects" }: { title: string; body: string; href?: string; cta?: string }) {
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{body}</p>
        <Button asChild variant="outline">
          <Link href={href}>{cta}</Link>
        </Button>
      </div>
    </PageShell>
  );
}
