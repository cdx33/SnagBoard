import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import seed from "@shared/feature-catalogue.seed.json";
import { planMerge, uniqueKey, type ImportRow, type MergePlan, type SkippedRow } from "@shared/catalogue-import";
import {
  CATALOGUE_FORMAT,
  FEATURE_LIMITS,
  catalogueFileSchema,
  type CatalogueFeature,
  type CatalogueFields,
  type CatalogueFile,
} from "@shared/features";
import { normalizeName } from "@shared/feature-match";
import { getDb } from "../db";
import { uniqueViolation } from "../db/errors";
import { featureCatalogue, featureIgnoredNames, type CatalogueRow } from "../db/schema";
import { ApiError } from "../http";
import type { IgnoredName } from "@/lib/features/types";

/** Team-wide feature catalogue (SPEC §8.2) and ignored component names (§8.3). */

export function toCatalogueFeature(r: CatalogueRow): CatalogueFeature {
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    kind: r.kind,
    vendor: r.vendor,
    matchRules: r.matchRules,
    statesToCheck: r.statesToCheck,
    notes: r.notes,
    active: r.active,
    version: r.version,
    updatedAt: r.updatedAt.toISOString(),
  };
}

let seeded = false;

/** First run: the catalogue table is empty → insert the seed file (concurrent calls are safe: ON CONFLICT DO NOTHING). */
export async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  const db = getDb();
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int`.mapWith(Number) }).from(featureCatalogue);
  if (n === 0) {
    const file = catalogueFileSchema.parse(seed);
    if (file.features.length) {
      await db
        .insert(featureCatalogue)
        .values(file.features.map((f) => ({ ...f })))
        .onConflictDoNothing();
    }
  }
  seeded = true;
}

export async function listCatalogue(): Promise<CatalogueFeature[]> {
  await ensureSeeded();
  const rows = await getDb().select().from(featureCatalogue).orderBy(asc(sql`lower(${featureCatalogue.name})`));
  return rows.map(toCatalogueFeature);
}

export async function getCatalogueFeature(id: string): Promise<CatalogueRow | null> {
  const [row] = await getDb().select().from(featureCatalogue).where(eq(featureCatalogue.id, id)).limit(1);
  return row ?? null;
}

const nameTaken = (name: string) => new ApiError("conflict", `A feature called "${name}" already exists.`);

export async function createFeature(fields: CatalogueFields): Promise<CatalogueFeature> {
  await ensureSeeded();
  const db = getDb();
  const keys = new Set((await db.select({ key: featureCatalogue.key }).from(featureCatalogue)).map((r) => r.key));
  if (keys.size >= FEATURE_LIMITS.catalogueSize) throw new ApiError("unprocessable", "The catalogue is full.");
  try {
    const [row] = await db
      .insert(featureCatalogue)
      .values({ ...fields, key: uniqueKey(fields.name, keys), matchRules: fields.matchRules.length ? fields.matchRules : [fields.name] })
      .returning();
    return toCatalogueFeature(row!);
  } catch (err) {
    if (uniqueViolation(err) !== null) throw nameTaken(fields.name);
    throw err;
  }
}

export async function updateFeature(id: string, version: number, fields: Partial<CatalogueFields>): Promise<CatalogueFeature> {
  const db = getDb();
  try {
    const [row] = await db
      .update(featureCatalogue)
      .set({ ...fields, version: sql`${featureCatalogue.version} + 1` })
      .where(sql`${featureCatalogue.id} = ${id} and ${featureCatalogue.version} = ${version}`)
      .returning();
    if (row) return toCatalogueFeature(row);
  } catch (err) {
    if (uniqueViolation(err) !== null) throw nameTaken(fields.name ?? "");
    throw err;
  }
  const latest = await getCatalogueFeature(id);
  if (!latest) throw new ApiError("not_found", "Feature not found.");
  throw new ApiError("conflict", "Someone else changed this feature — updated to the latest.", { latest: toCatalogueFeature(latest) });
}

/** Adds a match rule (exact component name) to a feature, if it isn't there yet. Last write wins (no version). */
export async function addRule(id: string, rule: string): Promise<CatalogueFeature> {
  const row = await getCatalogueFeature(id);
  if (!row) throw new ApiError("not_found", "Feature not found.");
  if (row.matchRules.some((r) => r.toLowerCase() === rule.toLowerCase())) return toCatalogueFeature(row);
  if (row.matchRules.length >= FEATURE_LIMITS.rules) throw new ApiError("unprocessable", "This feature already has the most rules allowed.");
  const [updated] = await getDb()
    .update(featureCatalogue)
    .set({ matchRules: sql`${featureCatalogue.matchRules} || ${JSON.stringify([rule])}::jsonb`, version: sql`${featureCatalogue.version} + 1` })
    .where(eq(featureCatalogue.id, id))
    .returning();
  return toCatalogueFeature(updated!);
}

/** Appends a state to States to check ("From the design", SPEC §8.1). Idempotent, case-insensitive. */
export async function addState(id: string, state: string): Promise<CatalogueFeature> {
  const row = await getCatalogueFeature(id);
  if (!row) throw new ApiError("not_found", "Feature not found.");
  if (row.statesToCheck.some((s) => s.toLowerCase() === state.toLowerCase())) return toCatalogueFeature(row);
  if (row.statesToCheck.length >= FEATURE_LIMITS.states) throw new ApiError("unprocessable", "This feature already has the most states allowed.");
  const [updated] = await getDb()
    .update(featureCatalogue)
    .set({ statesToCheck: sql`${featureCatalogue.statesToCheck} || ${JSON.stringify([state])}::jsonb`, version: sql`${featureCatalogue.version} + 1` })
    .where(eq(featureCatalogue.id, id))
    .returning();
  return toCatalogueFeature(updated!);
}

/** Plans an Excel/CSV import against the current catalogue (dry run and real run share it). */
export async function planImport(rows: readonly ImportRow[], skipped: readonly SkippedRow[]): Promise<MergePlan> {
  const existing = await listCatalogue();
  return planMerge(existing, rows, skipped);
}

/** Applies a merge plan in one batch. Never deletes. */
export async function applyImport(plan: MergePlan): Promise<{ created: number; updated: number }> {
  const db = getDb();
  const total = (await listCatalogue()).length + plan.create.length;
  if (total > FEATURE_LIMITS.catalogueSize) throw new ApiError("unprocessable", `The catalogue can hold at most ${FEATURE_LIMITS.catalogueSize} features.`);
  const statements = [
    ...(plan.create.length ? [db.insert(featureCatalogue).values(plan.create.map((c) => ({ ...c }))).onConflictDoNothing()] : []),
    ...plan.update.map((u) =>
      db
        .update(featureCatalogue)
        .set({ ...u.changes, version: sql`${featureCatalogue.version} + 1` })
        .where(eq(featureCatalogue.id, u.id)),
    ),
  ];
  if (statements.length) {
    const [first, ...rest] = statements;
    await db.batch([first!, ...rest]);
  }
  return { created: plan.create.length, updated: plan.update.length };
}

export async function exportCatalogue(): Promise<CatalogueFile> {
  const list = await listCatalogue();
  return {
    format: CATALOGUE_FORMAT,
    features: list.map(({ key, name, kind, vendor, matchRules, statesToCheck, notes, active }) => ({
      key,
      name,
      kind,
      vendor,
      matchRules,
      statesToCheck,
      notes,
      active,
    })),
  };
}

// ---------- ignored names (team-wide) ----------


export async function listIgnored(): Promise<IgnoredName[]> {
  const rows = await getDb().select().from(featureIgnoredNames).orderBy(asc(featureIgnoredNames.name));
  return rows.map((r) => ({ name: r.name, displayName: r.displayName, createdBy: r.createdBy, createdAt: r.createdAt.toISOString() }));
}

export async function ignoreName(displayName: string, by: string | null): Promise<void> {
  const name = normalizeName(displayName);
  if (!name) throw new ApiError("bad_request", "Name is empty.");
  await getDb().insert(featureIgnoredNames).values({ name, displayName: displayName.trim(), createdBy: by }).onConflictDoNothing();
}

export async function unignoreName(name: string): Promise<void> {
  await getDb().delete(featureIgnoredNames).where(eq(featureIgnoredNames.name, normalizeName(name)));
}
