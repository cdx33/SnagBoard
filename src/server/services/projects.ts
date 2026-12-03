import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { projects } from "../db/schema";

export type ProjectListItem = Pick<
  typeof projects.$inferSelect,
  "id" | "slug" | "name" | "status" | "currentRound" | "createdAt" | "updatedAt"
>;

/** Team only — never call for non-team users (SPEC §2: never list projects to them). */
export async function listProjects(): Promise<ProjectListItem[]> {
  return getDb()
    .select({
      id: projects.id,
      slug: projects.slug,
      name: projects.name,
      status: projects.status,
      currentRound: projects.currentRound,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
    })
    .from(projects)
    .where(isNull(projects.deletedAt))
    .orderBy(desc(projects.updatedAt));
}

export async function getProjectBySlug(slug: string) {
  const [row] = await getDb()
    .select()
    .from(projects)
    .where(and(eq(projects.slug, slug), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}
