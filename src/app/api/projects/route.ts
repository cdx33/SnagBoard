import { NextResponse } from "next/server";
import { createProjectBodySchema } from "@/lib/import/schemas";
import { LIMITS } from "@shared/constants";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { createImportProject } from "@/server/services/import";

/** Start an import: creates the project (`importing`) + categories, or returns the unfinished one (resume). */
export const POST = handle(async (req: Request) => {
  await requireTeam(req);
  const body = await parseJson(req, createProjectBodySchema, LIMITS.largeJsonBodyBytes);
  const result = await createImportProject(body, await getDisplayName());
  return NextResponse.json(result, { status: result.resumed ? 200 : 201 });
});
