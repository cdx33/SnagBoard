import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { newProjectSlug } from "@shared/slug";
import {
  importPlanSchema,
  projectFilePrefix,
  type CreateProjectBody,
  type CreateProjectResult,
  type ImportPlan,
  type ImportState,
  type PackageLookup,
  type RegisterScreen,
} from "@/lib/import/schemas";
import { getStorage } from "../storage";
import { getDb } from "../db";
import { uniqueViolation } from "../db/errors";
import { categories, projects, screens } from "../db/schema";
import { ApiError } from "../http";
import { detectFeatures } from "./features";
import { deleteInboxPackage } from "./inbox";

/** Postgres constraint name of a unique violation (drizzle wraps the driver error in `cause`). */
async function registeredKeys(projectId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ key: screens.key })
    .from(screens)
    .where(and(eq(screens.projectId, projectId), isNull(screens.deletedAt)));
  return rows.map((r) => r.key);
}

async function findImporting(packageId: string) {
  const [row] = await getDb()
    .select({ id: projects.id, slug: projects.slug, name: projects.name, importPlan: projects.importPlan })
    .from(projects)
    .where(and(eq(projects.packageId, packageId), eq(projects.status, "importing"), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}

async function resumeResult(row: { id: string; slug: string; importPlan: ImportPlan | null }): Promise<CreateProjectResult> {
  const plan = importPlanSchema.safeParse(row.importPlan);
  if (!plan.success) throw new ApiError("conflict", "This unfinished import can't be resumed. Delete it on the projects page and import again.");
  return { projectId: row.id, slug: row.slug, resumed: true, plan: plan.data, registeredKeys: await registeredKeys(row.id) };
}

/**
 * Creates a project in `importing` state with its categories (SPEC §10 step 6). If an unfinished
 * import of the same package exists, returns that one instead (resume) and ignores the new choices.
 */
export async function createImportProject(body: CreateProjectBody, createdBy: string | null): Promise<CreateProjectResult> {
  const existing = await findImporting(body.packageId);
  if (existing) return resumeResult(existing);

  const plan: ImportPlan = { screens: body.screens };
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = randomUUID();
    const slug = newProjectSlug();
    try {
      await getDb().batch([
        getDb().insert(projects).values({
          id,
          slug,
          name: body.name,
          figmaFileKey: body.source.figmaFileKey,
          figmaFileName: body.source.figmaFileName,
          figmaRootNodeId: body.source.rootNodeId,
          figmaUrl: body.source.figmaUrl,
          packageVersion: body.packageVersion,
          packageId: body.packageId,
          importPlan: plan,
          device: body.device,
          platforms: body.platforms,
          status: "importing",
          createdBy,
        }),
        getDb()
          .insert(categories)
          .values(body.categories.map((c) => ({ projectId: id, key: c.key, name: c.name, position: c.position }))),
      ]);
      return { projectId: id, slug, resumed: false, plan, registeredKeys: [] };
    } catch (err) {
      const constraint = uniqueViolation(err);
      if (constraint === "projects_importing_package_uq") {
        const raced = await findImporting(body.packageId);
        if (raced) return resumeResult(raced);
      }
      if (constraint === "projects_slug_uq") continue; // astronomically rare: new slug
      throw err;
    }
  }
  throw new ApiError("internal", "Could not create the project. Try again.");
}

async function getProjectRow(projectId: string) {
  const [row] = await getDb()
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
    .limit(1);
  if (!row) throw new ApiError("not_found", "Project not found.");
  return row;
}

/** For the upload-URL route (Refresh design data, SPEC §10): the project must exist and be ready. */
export async function assertReady(projectId: string): Promise<void> {
  const row = await getProjectRow(projectId);
  if (row.status !== "ready") throw new ApiError("conflict", "Finish the import first.");
}

/** For the upload-URL route: the project must exist and still be importing. */
export async function assertImporting(projectId: string): Promise<void> {
  const row = await getProjectRow(projectId);
  if (row.status !== "importing") throw new ApiError("conflict", "This project has finished importing.");
}

export async function getImportState(projectId: string): Promise<ImportState> {
  const row = await getProjectRow(projectId);
  const plan = importPlanSchema.safeParse(row.importPlan);
  return {
    project: { id: row.id, slug: row.slug, name: row.name, packageId: row.packageId, status: row.status },
    plan: plan.success ? plan.data : null,
    registeredKeys: await registeredKeys(row.id),
  };
}

export async function lookupPackage(packageId: string): Promise<PackageLookup> {
  const rows = await getDb()
    .select({ id: projects.id, slug: projects.slug, name: projects.name, status: projects.status })
    .from(projects)
    .where(and(eq(projects.packageId, packageId), isNull(projects.deletedAt)))
    .orderBy(sql`${projects.createdAt} desc`);
  const pick = (status: string) => {
    const r = rows.find((x) => x.status === status);
    return r ? { id: r.id, slug: r.slug, name: r.name } : null;
  };
  return { importing: pick("importing"), ready: pick("ready") ?? pick("archived") };
}

/** Batch-register uploaded screens; idempotent (upsert by `(projectId, key)`). Order/variants come from the plan. */
export async function registerScreens(projectId: string, items: RegisterScreen[]): Promise<{ registered: number }> {
  const row = await getProjectRow(projectId);
  if (row.status !== "importing") throw new ApiError("conflict", "This project has finished importing.");
  const plan = importPlanSchema.safeParse(row.importPlan);
  if (!plan.success) throw new ApiError("conflict", "This import has no screen list. Delete it and import again.");

  const planByKey = new Map(plan.data.screens.map((s) => [s.key, s]));
  const prefix = projectFilePrefix(projectId);
  const storage = getStorage();
  for (const s of items) {
    if (!planByKey.has(s.key)) throw new ApiError("unprocessable", `Screen ${s.key} is not part of this import.`);
    for (const url of [s.imageUrl, s.thumbUrl, s.annotationsUrl]) {
      if (!storage.keyFromUrl(url)?.startsWith(prefix)) throw new ApiError("unprocessable", `Screen ${s.key}: file URL is not in this project's storage.`);
    }
  }

  const cats = await getDb()
    .select({ id: categories.id, key: categories.key })
    .from(categories)
    .where(eq(categories.projectId, projectId));
  const categoryId = new Map(cats.map((c) => [c.key, c.id]));

  const values = items.map((s) => {
    const p = planByKey.get(s.key)!;
    const catId = categoryId.get(p.categoryKey);
    if (!catId) throw new ApiError("conflict", `Category for screen ${s.key} is missing.`);
    return {
      ...s,
      designContext: s.designContext ?? null,
      imageHash: s.imageHash ?? null,
      projectId,
      categoryId: catId,
      position: p.position,
      variantGroupKey: p.variantGroupKey,
      variantKind: p.variantKind,
    };
  });

  const excluded = (col: string) => sql.raw(`excluded.${col}`);
  await getDb()
    .insert(screens)
    .values(values)
    .onConflictDoUpdate({
      target: [screens.projectId, screens.key],
      set: {
        categoryId: excluded("category_id"),
        figmaNodeId: excluded("figma_node_id"),
        figmaName: excluded("figma_name"),
        displayName: excluded("display_name"),
        stateLabel: excluded("state_label"),
        position: excluded("position"),
        frameW: excluded("frame_w"),
        frameH: excluded("frame_h"),
        imageUrl: excluded("image_url"),
        imageW: excluded("image_w"),
        imageH: excluded("image_h"),
        imageScale: excluded("image_scale"),
        thumbUrl: excluded("thumb_url"),
        thumbW: excluded("thumb_w"),
        thumbH: excluded("thumb_h"),
        annotationsUrl: excluded("annotations_url"),
        designContext: excluded("design_context"),
        imageHash: excluded("image_hash"),
        variantGroupKey: excluded("variant_group_key"),
        variantKind: excluded("variant_kind"),
        deletedAt: null,
        updatedAt: new Date(),
        version: sql`${screens.version} + 1`,
      },
    });
  return { registered: values.length };
}

/** Verifies every planned screen is registered, then `status = ready`. Idempotent. Deletes the inbox copy. */
export async function finishImport(projectId: string): Promise<{ slug: string }> {
  const row = await getProjectRow(projectId);
  if (row.status !== "importing") return { slug: row.slug };
  const plan = importPlanSchema.safeParse(row.importPlan);
  if (!plan.success) throw new ApiError("conflict", "This import has no screen list. Delete it and import again.");

  const have = new Set(await registeredKeys(projectId));
  const missing = plan.data.screens.filter((s) => !have.has(s.key));
  if (missing.length > 0) {
    throw new ApiError("conflict", `${missing.length} screen(s) are not uploaded yet. Resume the import.`, {
      missing: missing.map((s) => s.key),
    });
  }

  await getDb()
    .update(projects)
    .set({ status: "ready", importPlan: null, version: sql`${projects.version} + 1` })
    .where(and(eq(projects.id, projectId), eq(projects.status, "importing")));

  // Feature detection (SPEC §10 step 7, §8.3). A failure doesn't fail the import: Re-detect is on the Features page.
  try {
    const [ready] = await getDb().select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (ready) await detectFeatures(ready);
  } catch (err) {
    console.error("finish: feature detection failed", err instanceof Error ? err.message : err);
  }

  try {
    await deleteInboxPackage(row.packageId);
  } catch (err) {
    console.error("finish: could not delete inbox package", err instanceof Error ? err.message : err);
  }
  return { slug: row.slug };
}
