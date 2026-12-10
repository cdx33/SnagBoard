import Link from "next/link";
import { PageShell } from "@/components/app/top-bar";
import { ResumeCopyButton } from "@/components/projects/resume-copy-button";
import { Button } from "@/components/ui/button";
import { getTeam } from "@/server/auth/team";

/** Shown instead of a project page while its import is unfinished. */
export async function ProjectImporting({ name, projectId, slug, copying = false }: { name: string; projectId: string; slug: string; copying?: boolean }) {
  const team = await getTeam();
  if (copying) {
    return (
      <PageShell>
        <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
          <h1 className="text-xl font-semibold">{name}</h1>
          <p className="text-muted-foreground">
            {team
              ? "This project is a copy and its images are still being copied."
              : "This project is still being copied. Open the link again in a minute."}
          </p>
          {team ? <ResumeCopyButton project={{ projectId, slug, name }} /> : null}
        </div>
      </PageShell>
    );
  }
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <h1 className="text-xl font-semibold">{name}</h1>
        <p className="text-muted-foreground">
          {team
            ? "This project's import isn't finished. Resume it with the same package file to continue where it stopped."
            : "This project's import isn't finished yet. Ask your team to finish the import, then open the link again."}
        </p>
        {team ? (
          <Button asChild>
            <Link href={`/import?resume=${projectId}`}>Resume import</Link>
          </Button>
        ) : null}
      </div>
    </PageShell>
  );
}

/** Project has no screens left (all deleted by the team). */
export function ProjectEmpty({ name }: { name: string }) {
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <h1 className="text-xl font-semibold">{name}</h1>
        <p className="text-muted-foreground">This project has no screens left. Ask your team to import the designs again.</p>
      </div>
    </PageShell>
  );
}
