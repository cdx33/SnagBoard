import Link from "next/link";
import { PageShell } from "@/components/app/top-bar";
import { Button } from "@/components/ui/button";

export default function ProjectNotFound() {
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <h1 className="text-xl font-semibold">Project not found</h1>
        <p className="text-muted-foreground">
          This link doesn&apos;t match a project. It may have been deleted, or the link is incomplete — ask the person
          who shared it for a new link.
        </p>
        <Button asChild variant="outline">
          <Link href="/">Go to home</Link>
        </Button>
      </div>
    </PageShell>
  );
}
