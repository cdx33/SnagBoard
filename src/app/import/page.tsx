import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/app/top-bar";
import { UnlockForm } from "@/components/app/unlock-form";
import { Button } from "@/components/ui/button";
import { getTeam } from "@/server/auth/team";

export const metadata: Metadata = { title: "New project" };

/** Placeholder — the import wizard is built in B03. */
export default async function ImportPage() {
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
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <h1 className="text-xl font-semibold">New project</h1>
        <p className="text-muted-foreground">Importing design packages is coming soon.</p>
        <Button asChild variant="outline">
          <Link href="/">Back to projects</Link>
        </Button>
      </div>
    </PageShell>
  );
}
