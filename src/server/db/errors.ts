/** The constraint name of a Postgres unique violation (23505) anywhere in an error's cause chain; null otherwise. */
export function uniqueViolation(err: unknown): string | null {
  let e: unknown = err;
  for (let i = 0; i < 4 && e; i++) {
    const rec = e as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (rec.code === "23505") return typeof rec.constraint === "string" ? rec.constraint : "";
    e = rec.cause;
  }
  return null;
}
