import Link from "next/link";
import { PageShell } from "@/components/app/top-bar";
import { Button } from "@/components/ui/button";
import { getTeam } from "@/server/auth/team";

/** Shown instead of a project page while its import is unfinished. */
export async function ProjectImporting({ name, projectId }: { name: string; projectId: string }) {
  const team = await getTeam();
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <h1 className="text-xl font-semibold">{name}</h1>
        <p className="text-muted-foreground">This project is still importing. Try again in a few minutes.</p>
        {team ? (
          <Button asChild>
            <Link href={`/import?resume=${projectId}`}>Resume import</Link>
          </Button>
        ) : null}
      </div>
    </PageShell>
  );
}

/** Project has no screens left (all deleted). */
export function ProjectEmpty({ name }: { name: string }) {
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <h1 className="text-xl font-semibold">{name}</h1>
        <p className="text-muted-foreground">This project has no screens. Ask your team to import the designs again.</p>
      </div>
    </PageShell>
  );
}
