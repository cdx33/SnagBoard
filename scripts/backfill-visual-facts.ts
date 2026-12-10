/**
 * Backfill visual facts (SPEC §9.4) for build-side issues that have none (or older ones):
 *   npm run facts:backfill                     # every project
 *   npm run facts:backfill -- --project <slug> # one project
 * Uses DATABASE_URL (and NEON_LOCAL_HTTP_URL for the local test DB). Prints a count; never deletes anything.
 */
import { eq } from "drizzle-orm";
import { getDb } from "../src/server/db";
import { projects } from "../src/server/db/schema";
import { measureIssue, missingFacts } from "../src/server/visual-facts";

async function main() {
  const i = process.argv.indexOf("--project");
  const slug = i > 0 ? process.argv[i + 1] : null;
  let projectId: string | null = null;
  if (slug) {
    const [p] = await getDb().select({ id: projects.id }).from(projects).where(eq(projects.slug, slug)).limit(1);
    if (!p) throw new Error(`No project with link code ${slug}.`);
    projectId = p.id;
  }
  let done = 0;
  let failed = 0;
  const seen = new Set<string>();
  for (;;) {
    const ids = (await missingFacts(projectId, 50)).filter((id) => !seen.has(id));
    if (ids.length === 0) break;
    for (const id of ids) {
      seen.add(id);
      try {
        await measureIssue(id);
        done++;
      } catch (err) {
        failed++;
        console.error(`Issue ${id}:`, err instanceof Error ? err.message : err);
      }
    }
    console.log(`Measured ${done} issue(s)…`);
  }
  console.log(`Done: ${done} measured, ${failed} failed.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
