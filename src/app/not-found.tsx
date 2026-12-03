import Link from "next/link";
import { PageShell } from "@/components/app/top-bar";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <PageShell>
      <div className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4">
        <h1 className="text-xl font-semibold">Page not found</h1>
        <p className="text-muted-foreground">Check the link, or go back to the start.</p>
        <Button asChild variant="outline">
          <Link href="/">Go to home</Link>
        </Button>
      </div>
    </PageShell>
  );
}
