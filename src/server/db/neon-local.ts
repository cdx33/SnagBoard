import { neonConfig } from "@neondatabase/serverless";

/**
 * Dev/test only: with `NEON_LOCAL_HTTP_URL` set (e.g. http://127.0.0.1:4444/sql), the Neon HTTP driver talks to
 * `scripts/neon-local-http.ts`, which runs the queries on a local Postgres. Ignored on Vercel.
 * No `server-only` here so `scripts/migrate.ts` can use it too.
 */
export function applyLocalNeonEndpoint(): void {
  const url = process.env.NEON_LOCAL_HTTP_URL;
  if (!url || process.env.VERCEL) return;
  neonConfig.fetchEndpoint = url;
}
