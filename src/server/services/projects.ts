import "server-only";
import { cache } from "react";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { PLATFORMS, type Platform } from "@shared/constants";
import { projectFilePrefix } from "@/lib/import/schemas";
import { getStorage } from "../storage";
import { getDb } from "../db";
import { issues, projects, screens } from "../db/schema";
import { ApiError } from "../http";
import { maybeCompleteFirstPass } from "./steps";
import { visibleScreen } from "./visible-screen";

export type ProjectListItem = Pick<
  typeof projects.$inferSelect,
  "id" | "slug" | "name" | "status" | "currentRound" | "createdAt" | "updatedAt" | "version"
> & { screenCount: number; openIssueCount: number; copiedFrom: { name: string; at: string; copying: boolean } | null };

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
        copiedFrom: projects.copiedFrom,
      })
      .from(projects)
      .where(isNull(projects.deletedAt))
      .orderBy(desc(projects.createdAt)),
    db
      .select({ projectId: screens.projectId, n: count() })
      .from(screens)
      .where(visibleScreen())
      .groupBy(screens.projectId),
    db
      .select({ projectId: issues.projectId, n: count() })
      .from(issues)
      .where(and(isNull(issues.deletedAt), isNull(issues.duplicateOf), eq(issues.status, "open")))
      .groupBy(issues.projectId),
  ]);
  const screensBy = new Map(screenCounts.map((r) => [r.projectId, r.n]));
  const issuesBy = new Map(issueCounts.map((r) => [r.projectId, r.n]));
  return rows.map(({ copiedFrom, ...p }) => ({
    ...p,
    copiedFrom: copiedFrom ? { name: copiedFrom.name, at: copiedFrom.at, copying: copiedFrom.progress !== undefined } : null,
    screenCount: screensBy.get(p.id) ?? 0, openIssueCount: issuesBy.get(p.id) ?? 0,
  }));
}

/** Cached per request, so `generateMetadata` and the page share one query. */
export const getProjectBySlug = cache(async (slug: string) => {
  const [row] = await getDb()
    .select()
    .from(projects)
    .where(and(eq(projects.slug, slug), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
});

export async function getProjectById(id: string) {
  const [row] = await getDb()
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}

/** Rename and/or archive/restore with optimistic concurrency (409 + latest on version mismatch). */
export async function updateProject(
  id: string,
  change: { version: number; name?: string; archived?: boolean; platforms?: Platform[]; vennStoreKey?: string | null; vennCompareStores?: string[] },
  by: string | null = null,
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
    .set({
      name: change.name ?? current.name,
      status,
      platforms: change.platforms ?? current.platforms,
      vennStoreKey: change.vennStoreKey === undefined ? current.vennStoreKey : change.vennStoreKey,
      vennCompareStores: change.vennCompareStores ?? current.vennCompareStores,
      version: sql`${projects.version} + 1`,
    })
    .where(and(eq(projects.id, id), eq(projects.version, change.version)))
    .returning();
  if (!row) {
    const latest = await getProjectById(id);
    throw new ApiError("conflict", "Someone else changed this project — updated to the latest.", {
      latest: latest ? summary(latest) : null,
    });
  }
  // Turning a platform off can complete the first pass (SPEC §5), never undo it.
  if (change.platforms && row.status !== "importing") {
    const done = await maybeCompleteFirstPass(row, by);
    if (done) return summary({ ...row, firstPassCompletedAt: new Date(done) });
  }
  return summary(row);
}

/** Permanent delete (team, name typed to confirm): stored files under the project prefix, then the rows (cascade). */
export async function deleteProject(id: string, confirmName: string): Promise<void> {
  const current = await getProjectById(id);
  if (!current) throw new ApiError("not_found", "Project not found.");
  if (confirmName.trim() !== current.name.trim()) throw new ApiError("unprocessable", "The name you typed doesn't match the project name.");
  await getStorage().deletePrefix(projectFilePrefix(id));
  await getDb().delete(projects).where(eq(projects.id, id));
}

export interface ProjectSummary {
  id: string;
  slug: string;
  name: string;
  status: (typeof projects.$inferSelect)["status"];
  platforms: Platform[];
  firstPassCompletedAt: string | null;
  /** B19: Venn store (SPEC §4). */
  vennStoreKey: string | null;
  vennCompareStores: string[];
  version: number;
}

function summary(p: typeof projects.$inferSelect): ProjectSummary {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    status: p.status,
    platforms: PLATFORMS.filter((x) => p.platforms.includes(x)),
    firstPassCompletedAt: p.firstPassCompletedAt?.toISOString() ?? null,
    vennStoreKey: p.vennStoreKey,
    vennCompareStores: p.vennCompareStores,
    version: p.version,
  };
}
