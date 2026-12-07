import "server-only";
import { z } from "zod";
import { screenKeySchema } from "@shared/package-schema";
import { isProjectSlug } from "@shared/slug";
import { ApiError } from "./http";

const uuid = z.uuid();

/** Project ids are uuids; anything else is a 404 without touching the DB. */
export function projectIdParam(id: string): string {
  if (!uuid.safeParse(id).success) throw new ApiError("not_found", "Project not found.");
  return id;
}

/** Project slugs (SPEC §2); anything else is a 404 without touching the DB. */
export function slugParam(slug: string): string {
  if (!isProjectSlug(slug)) throw new ApiError("not_found", "Project not found.");
  return slug;
}

/** Screen keys like `101-530`; anything else is a 404. */
export function screenKeyParam(key: string): string {
  if (!screenKeySchema.safeParse(key).success) throw new ApiError("not_found", "Screen not found.");
  return key;
}

const issueNumber = z.coerce.number().int().positive().max(2_147_483_647);

/** Issue numbers (`#12` → `12`); anything else is a 404. */
export function issueNumberParam(value: string): number {
  const parsed = /^\d+$/.test(value) ? issueNumber.safeParse(value) : null;
  if (!parsed?.success) throw new ApiError("not_found", "Issue not found.");
  return parsed.data;
}

/** Reply ids are uuids; anything else is a 404. */
export function replyIdParam(id: string): string {
  if (!uuid.safeParse(id).success) throw new ApiError("not_found", "Reply not found.");
  return id;
}

/** Catalogue feature / occurrence ids are uuids; anything else is a 404. */
export function featureIdParam(id: string): string {
  if (!uuid.safeParse(id).success) throw new ApiError("not_found", "Feature not found.");
  return id;
}

export function occurrenceIdParam(id: string): string {
  if (!uuid.safeParse(id).success) throw new ApiError("not_found", "Not found.");
  return id;
}
