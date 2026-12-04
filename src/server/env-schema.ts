import { z } from "zod";

/**
 * Environment contract (SPEC §3). Pure module: no `server-only`, so `next.config.ts` and the
 * packager can import it. Never log or return values — only names.
 */

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

export const STORAGE_DRIVERS = ["r2", "local"] as const;
export type StorageDriver = (typeof STORAGE_DRIVERS)[number];

/** R2 data-location jurisdictions with their own S3 endpoint (`<account>.<jurisdiction>.r2.cloudflarestorage.com`). */
export const R2_JURISDICTIONS = ["eu", "fedramp"] as const;
export type R2Jurisdiction = (typeof R2_JURISDICTIONS)[number];

/** File storage (SPEC §3): Cloudflare R2 in production, files on disk in dev and tests. */
export const storageEnvSchema = z.object({
  STORAGE_DRIVER: z.preprocess(emptyToUndefined, z.enum(STORAGE_DRIVERS, { error: 'must be "r2" or "local"' }).optional()),
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET: optionalString,
  // Only for buckets created with a jurisdiction (e.g. EU); unset = the default endpoint.
  R2_JURISDICTION: z.preprocess(
    (v) => (typeof v === "string" ? emptyToUndefined(v.trim().toLowerCase()) : v),
    z.enum(R2_JURISDICTIONS, { error: 'must be "eu", "fedramp" or empty' }).optional(),
  ),
  R2_PUBLIC_URL: z.preprocess(
    emptyToUndefined,
    z.url({ protocol: /^https$/, error: "must be an https URL like https://pub-xxxx.r2.dev" }).optional(),
  ),
  STORAGE_LOCAL_URL: z.preprocess(emptyToUndefined, z.url({ error: "must be a URL like http://localhost:3000/api/storage" }).optional()),
  STORAGE_LOCAL_DIR: optionalString,
});

export type StorageEnv = z.infer<typeof storageEnvSchema>;
/** Storage env with the driver resolved (explicit `STORAGE_DRIVER` or the default). */
export type ResolvedStorageEnv = Omit<StorageEnv, "STORAGE_DRIVER"> & { STORAGE_DRIVER: StorageDriver };

const R2_VARS = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL"] as const;

/** The app's default: `local` in dev and tests, `r2` in production builds. */
export function defaultStorageDriver(nodeEnv: string | undefined): StorageDriver {
  return nodeEnv === "production" ? "r2" : "local";
}

export const envSchema = z.object({
  DATABASE_URL: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: "is missing" })
      .refine((v) => /^postgres(ql)?:\/\//.test(v), "must be a postgres:// connection string"),
  ),
  TEAM_PASSCODE: z.preprocess(
    emptyToUndefined,
    z.string({ error: "is missing" }).min(4, "must be at least 4 characters"),
  ),
  SESSION_SECRET: z.preprocess(
    emptyToUndefined,
    z.string({ error: "is missing" }).min(32, "must be at least 32 characters"),
  ),
  NEXT_PUBLIC_APP_NAME: z.preprocess(emptyToUndefined, z.string().default("Snagboard")),
  NEXT_PUBLIC_JIRA_BASE_URL: z.preprocess(
    emptyToUndefined,
    z.url({ error: "must be a URL like https://yourco.atlassian.net" }).optional(),
  ),
  // Packager only — optional for the web app.
  FIGMA_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  SNAGBOARD_URL: z.preprocess(emptyToUndefined, z.url({ error: "must be a URL" }).optional()),
});

export type Env = z.infer<typeof envSchema> & ResolvedStorageEnv;

export type EnvProblem = { name: string; message: string };

export type EnvResult = { ok: true; env: Env } | { ok: false; problems: EnvProblem[] };

function issuesToProblems(issues: z.core.$ZodIssue[]): EnvProblem[] {
  return issues.map((issue) => ({ name: String(issue.path[0] ?? "env"), message: issue.message }));
}

export type StorageEnvResult = { ok: true; env: ResolvedStorageEnv } | { ok: false; problems: EnvProblem[] };

/**
 * Storage part of the env, with the driver resolved. `r2` needs every `R2_*` var; `local` can't run
 * on Vercel (read-only, per-instance filesystem).
 */
export function parseStorageEnv(source: Record<string, string | undefined>, defaultDriver: StorageDriver): StorageEnvResult {
  const result = storageEnvSchema.safeParse(source);
  if (!result.success) return { ok: false, problems: issuesToProblems(result.error.issues) };
  const driver = result.data.STORAGE_DRIVER ?? defaultDriver;
  const problems: EnvProblem[] = [];
  if (driver === "r2") {
    for (const name of R2_VARS) {
      if (!result.data[name]) problems.push({ name, message: "is missing (needed for R2 file storage)" });
    }
  } else if (source.VERCEL) {
    problems.push({ name: "STORAGE_DRIVER", message: 'can\'t be "local" on Vercel — use "r2"' });
  }
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, env: { ...result.data, STORAGE_DRIVER: driver } };
}

export function parseEnv(source: Record<string, string | undefined>): EnvResult {
  const result = envSchema.safeParse(source);
  const storage = parseStorageEnv(source, defaultStorageDriver(source.NODE_ENV));
  const problems = [...(result.success ? [] : issuesToProblems(result.error.issues)), ...(storage.ok ? [] : storage.problems)];
  if (!result.success || !storage.ok) return { ok: false, problems };
  return { ok: true, env: { ...result.data, ...storage.env } };
}

export function formatEnvProblems(problems: EnvProblem[]): string {
  return problems.map((p) => `- ${p.name} ${p.message}`).join("\n");
}
