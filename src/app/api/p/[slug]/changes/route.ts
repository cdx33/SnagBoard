import { NextResponse } from "next/server";
import { z } from "zod";
import { LIMITS } from "@shared/constants";
import { getDisplayName } from "@/server/auth/name";
import { getTeam, hasPasscodeHeader, requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { applyChanges, planChanges, planVersions } from "@/server/services/changes";
import { requireWritableProject } from "@/server/services/steps";

/** Apply-only fields next to the snag-changes@1 JSON: the preview rows to apply, and the versions the preview saw. */
const applyOptions = z.object({
  apply: z.array(z.string().max(40)).max(1000).optional(),
  versions: z.record(z.string().regex(/^\d+$/), z.number().int().nonnegative()).optional(),
});

/**
 * Paste from Claude — `snag-changes@1` (SPEC §9, PACKAGE-FORMAT §6). `?dryRun=1` returns the preview rows. Apply takes
 * the same JSON, optionally with `"apply": ["<row id>", …]` to pick rows (default: every row that can apply) and the
 * preview's `"versions"` (an issue edited since → 409). New
 * suggestions: any link holder; changes to existing issues: team cookie or `x-snag-passcode`. All-or-nothing (409).
 */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/changes">) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const body = await parseJson(req, z.unknown(), LIMITS.largeJsonBodyBytes);
  const team = hasPasscodeHeader(req) || (await getTeam());

  if (new URL(req.url).searchParams.get("dryRun") === "1") {
    const plan = await planChanges(project, body);
    return NextResponse.json({ note: plan.note, rows: plan.rows, team, versions: planVersions(plan) });
  }
  const { apply, versions } = applyOptions.parse(typeof body === "object" && body !== null ? body : {});
  const selected = apply ? new Set(apply) : null;
  const by = hasPasscodeHeader(req) ? "api" : ((await getDisplayName()) ?? null);
  return NextResponse.json(await applyChanges(project, body, { by, team, selected, versions: versions ?? null }), { status: 201 });
});
