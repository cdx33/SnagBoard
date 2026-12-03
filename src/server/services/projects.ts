import "server-only";
import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import { projectBlobPrefix } from "@/lib/import/schemas";
import { deleteBlobPrefix } from "../blob";
import { getDb } from "../db";
import { categories, issues, projects, screens } from "../db/schema";
import { ApiError } from "../http";

export type ProjectListItem = Pick<
  typeof projects.$inferSelect,
  "id" | "slug" | "name" | "status" | "currentRound" | "createdAt" | "updatedAt" | "version"
> & { screenCount: number; openIssueCount: number };

/** Team only — never call for non-team users (SPEC §2: never list projects to them). */
export async function listProjects(): Promise<ProjectListItem[]> {
  const db = getDb();
  const [rows, screenCounts, issueCounts] = await Promise.all([
    db
      .select({
        id: projects.id,
        slug: projects.slug,
        name: projects.name,
        status: projects.status,
        currentRound: projects.currentRound,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
        version: projects.version,
      })
      .from(projects)
      .where(isNull(projects.deletedAt))
      .orderBy(desc(projects.createdAt)),
    db
      .select({ projectId: screens.projectId, n: count() })
      .from(screens)
      .where(isNull(screens.deletedAt))
      .groupBy(screens.projectId),
    db
      .select({ projectId: issues.projectId, n: count() })
      .from(issues)
      .where(and(isNull(issues.deletedAt), eq(issues.status, "open")))
      .groupBy(issues.projectId),
  ]);
  const screensBy = new Map(screenCounts.map((r) => [r.projectId, r.n]));
  const issuesBy = new Map(issueCounts.map((r) => [r.projectId, r.n]));
  return rows.map((p) => ({ ...p, screenCount: screensBy.get(p.id) ?? 0, openIssueCount: issuesBy.get(p.id) ?? 0 }));
}

export async function getProjectBySlug(slug: string) {
  const [row] = await getDb()
    .select()
    .from(projects)
    .where(and(eq(projects.slug, slug), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function getProjectById(id: string) {
  const [row] = await getDb()
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Categories + screens in project order (temporary list view until B04's step view). */
export async function listProjectScreens(projectId: string) {
  const db = getDb();
  const [cats, rows] = await Promise.all([
    db.select().from(categories).where(eq(categories.projectId, projectId)).orderBy(asc(categories.position)),
    db
      .select()
      .from(screens)
      .where(and(eq(screens.projectId, projectId), isNull(screens.deletedAt)))
      .orderBy(asc(screens.position)),
  ]);
  return cats
    .map((c) => ({ ...c, screens: rows.filter((s) => s.categoryId === c.id) }))
    .filter((c) => c.screens.length > 0);
}

/** Rename and/or archive/restore with optimistic concurrency (409 + latest on version mismatch). */
export async function updateProject(
  id: string,
  change: { version: number; name?: string; archived?: boolean },
): Promise<ProjectSummary> {
  const current = await getProjectById(id);
  if (!current) throw new ApiError("not_found", "Project not found.");
  if (current.version !== change.version) {
    throw new ApiError("conflict", "Someone else changed this project — updated to the latest.", { latest: summary(current) });
  }
  let status = current.status;
  if (change.archived === true) {
    if (current.status === "importing") throw new ApiError("conflict", "Finish or delete the import before archiving.");
    status = "archived";
  } else if (change.archived === false && current.status === "archived") {
    status = "ready";
  }
  const [row] = await getDb()
    .update(projects)
    .set({ name: change.name ?? current.name, status, version: sql`${projects.version} + 1` })
    .where(and(eq(projects.id, id), eq(projects.version, change.version)))
    .returning();
  if (!row) {
    const latest = await getProjectById(id);
    throw new ApiError("conflict", "Someone else changed this project — updated to the latest.", {
      latest: latest ? summary(latest) : null,
    });
  }
  return summary(row);
}

/** Permanent delete (team, name typed to confirm): Blob files under the project prefix, then the rows (cascade). */
export async function deleteProject(id: string, confirmName: string): Promise<void> {
  const current = await getProjectById(id);
  if (!current) throw new ApiError("not_found", "Project not found.");
  if (confirmName.trim() !== current.name.trim()) throw new ApiError("unprocessable", "The name you typed doesn't match the project name.");
  await deleteBlobPrefix(projectBlobPrefix(id));
  await getDb().delete(projects).where(eq(projects.id, id));
}

export interface ProjectSummary {
  id: string;
  slug: string;
  name: string;
  status: (typeof projects.$inferSelect)["status"];
  version: number;
}

function summary(p: typeof projects.$inferSelect): ProjectSummary {
  return { id: p.id, slug: p.slug, name: p.name, status: p.status, version: p.version };
}
