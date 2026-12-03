import "server-only";
import { type Env, type EnvProblem, formatEnvProblems, parseEnv } from "./env-schema";

export class EnvError extends Error {
  constructor(public readonly problems: EnvProblem[]) {
    super(`Snagboard is not configured:\n${formatEnvProblems(problems)}`);
    this.name = "EnvError";
  }
}

let cached: Env | undefined;

/** Validated env. Throws `EnvError` (names only, never values) when something is missing. */
export function getEnv(): Env {
  if (cached) return cached;
  const result = parseEnv(process.env);
  if (!result.ok) throw new EnvError(result.problems);
  cached = result.env;
  return cached;
}

/** For the root layout: list of problems, or null when the app is configured. */
export function getEnvProblems(): EnvProblem[] | null {
  const result = parseEnv(process.env);
  return result.ok ? null : result.problems;
}
