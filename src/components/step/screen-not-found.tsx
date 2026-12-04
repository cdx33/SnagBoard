import Link from "next/link";
import { PageShell } from "@/components/app/top-bar";
import { Button } from "@/components/ui/button";

/** Unknown or deleted screen key inside an existing project (B04). */
export function ScreenNotFound({
  projectName,
  firstHref,
  dashboardHref,
}: {
  projectName: string;
  firstHref: string | null;
  dashboardHref?: string;
}) {
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <p className="text-muted-foreground text-sm">{projectName}</p>
        <h1 className="text-xl font-semibold">Screen not found</h1>
        <p className="text-muted-foreground">
          This screen isn&apos;t in the project any more (it may have been deleted), or the link is incomplete.
        </p>
        <div className="flex flex-wrap gap-2">
          {firstHref ? (
            <Button asChild>
              <Link href={firstHref}>Go to the first screen</Link>
            </Button>
          ) : null}
          {dashboardHref ? (
            <Button asChild variant="outline">
              <Link href={dashboardHref}>Open the dashboard</Link>
            </Button>
          ) : null}
        </div>
      </div>
    </PageShell>
  );
}
