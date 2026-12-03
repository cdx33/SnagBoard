import "server-only";
import { z } from "zod";
import { ApiError } from "./http";

const uuid = z.uuid();

/** Project ids are uuids; anything else is a 404 without touching the DB. */
export function projectIdParam(id: string): string {
  if (!uuid.safeParse(id).success) throw new ApiError("not_found", "Project not found.");
  return id;
}
