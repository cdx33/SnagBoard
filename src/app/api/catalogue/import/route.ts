import { NextResponse } from "next/server";
import { catalogueImportBodySchema } from "@/lib/features/schemas";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { applyImport, planImport } from "@/server/services/catalogue";

const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Excel/CSV import (team, SPEC §8.2): rows parsed in the browser are merged by name. `dryRun` returns the plan
 * (create / update / unchanged / skipped); otherwise it is applied in one batch. Never deletes.
 */
export const POST = handle(async (req: Request) => {
  await requireTeam(req);
  const { rows, skipped, dryRun } = await parseJson(req, catalogueImportBodySchema, MAX_BYTES);
  const plan = await planImport(rows, skipped);
  if (dryRun) return NextResponse.json({ plan });
  return NextResponse.json({ plan, result: await applyImport(plan) });
});
