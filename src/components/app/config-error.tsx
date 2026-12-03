import type { EnvProblem } from "@/server/env-schema";

/** Shown instead of the app when env vars are missing (names only, never values). */
export function ConfigError({ problems }: { problems: EnvProblem[] }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 p-8">
      <h1 className="text-xl font-semibold">Snagboard is not set up yet</h1>
      <p className="text-muted-foreground">
        These environment variables are missing or invalid. Add them in Vercel (Settings → Environment Variables) or
        in <code>.env.local</code> for local development, then restart.
      </p>
      <ul className="rounded-lg border bg-white p-4 font-mono text-sm">
        {problems.map((p) => (
          <li key={p.name}>
            <span className="font-semibold">{p.name}</span> {p.message}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-sm">See .env.example for what each one is.</p>
    </main>
  );
}
