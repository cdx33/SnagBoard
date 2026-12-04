import { NextResponse } from "next/server";
import { z } from "zod";
import { LIMITS } from "@shared/constants";
import { getDisplayName } from "@/server/auth/name";
import { hasPasscodeHeader, requireWriter } from "@/server/auth/team";
import { ApiError, handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { requireWritableProject } from "@/server/services/steps";
import { addSuggestions, planSuggestions } from "@/server/services/suggestions";

/**
 * Paste Claude suggestions (`snag-suggestions@1`). Any link holder (the dialog) or a script with
 * `x-snag-passcode`. `?dryRun=1` only checks and returns the preview rows. Valid suggestions are
 * created as `suggested` / `claude`; invalid ones are listed in `skipped`, never guessed.
 */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/suggestions">) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const body = await parseJson(req, z.unknown(), LIMITS.largeJsonBodyBytes);
  const plan = await planSuggestions(project, body);
  const skipped = plan.rows.filter((r) => !r.ok);

  if (new URL(req.url).searchParams.get("dryRun") === "1") {
    return NextResponse.json({ rows: plan.rows, valid: plan.planned.length, skipped: skipped.length });
  }
  if (plan.planned.length === 0) {
    throw new ApiError("unprocessable", "None of the suggestions can be added. Fix the errors and paste again.", { skipped });
  }
  const created = await addSuggestions(project, plan, hasPasscodeHeader(req) ? "api" : ((await getDisplayName()) ?? null));
  return NextResponse.json({ created, skipped }, { status: 201 });
});
