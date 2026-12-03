"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto mt-16 flex w-full max-w-md flex-col items-start gap-4 p-6">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-muted-foreground">
        The page could not load. Try again; if it keeps happening, share this code with your team:{" "}
        <code>{error.digest ?? "no code"}</code>
      </p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
