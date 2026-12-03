"use client";

import "./globals.css";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <main className="mx-auto mt-16 flex max-w-md flex-col items-start gap-4 p-6">
          <h1 className="text-xl font-semibold">Something went wrong</h1>
          <p className="text-muted-foreground">
            Reload the page. If it keeps happening, share this code with your team: <code>{error.digest ?? "no code"}</code>
          </p>
          <button type="button" onClick={reset} className="rounded-lg bg-primary px-3 py-1.5 text-primary-foreground">
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
