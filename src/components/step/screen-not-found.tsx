import Link from "next/link";
import { PageShell } from "@/components/app/top-bar";
import { Button } from "@/components/ui/button";

/** Unknown or deleted screen key inside an existing project (B04). */
export function ScreenNotFound({ projectName, firstHref }: { projectName: string; firstHref: string | null }) {
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <p className="text-muted-foreground text-sm">{projectName}</p>
        <h1 className="text-xl font-semibold">Screen not found</h1>
        <p className="text-muted-foreground">This screen isn&apos;t in the project any more, or the link is incomplete.</p>
        {firstHref ? (
          <Button asChild>
            <Link href={firstHref}>Go to the first screen</Link>
          </Button>
        ) : null}
      </div>
    </PageShell>
  );
}
