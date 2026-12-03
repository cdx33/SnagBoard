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
