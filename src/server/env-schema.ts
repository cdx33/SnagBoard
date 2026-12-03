import { z } from "zod";

/**
 * Environment contract (SPEC §3). Pure module: no `server-only`, so `next.config.ts`
 * can import it to fail Vercel builds early. Never log or return values — only names.
 */

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const envSchema = z.object({
  DATABASE_URL: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: "is missing" })
      .refine((v) => /^postgres(ql)?:\/\//.test(v), "must be a postgres:// connection string"),
  ),
  BLOB_READ_WRITE_TOKEN: z.preprocess(emptyToUndefined, z.string({ error: "is missing" })),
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

export type Env = z.infer<typeof envSchema>;

export type EnvProblem = { name: string; message: string };

export type EnvResult = { ok: true; env: Env } | { ok: false; problems: EnvProblem[] };

export function parseEnv(source: Record<string, string | undefined>): EnvResult {
  const result = envSchema.safeParse(source);
  if (result.success) return { ok: true, env: result.data };
  const problems = result.error.issues.map((issue) => ({
    name: String(issue.path[0] ?? "env"),
    message: issue.message,
  }));
  return { ok: false, problems };
}

export function formatEnvProblems(problems: EnvProblem[]): string {
  return problems.map((p) => `- ${p.name} ${p.message}`).join("\n");
}
