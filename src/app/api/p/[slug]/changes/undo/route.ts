import { NextResponse } from "next/server";
import { z } from "zod";
import { getDisplayName } from "@/server/auth/name";
import { getTeam, hasPasscodeHeader, requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { undoChanges } from "@/server/services/changes";
import { requireWritableProject } from "@/server/services/steps";

/** Undo one Paste from Claude batch: `{ "batch": "<id>" }` (SPEC §9). Same permissions as applying it. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/changes/undo">) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const { batch } = await parseJson(req, z.object({ batch: z.uuid() }));
  const team = hasPasscodeHeader(req) || (await getTeam());
  const by = hasPasscodeHeader(req) ? "api" : ((await getDisplayName()) ?? null);
  return NextResponse.json(await undoChanges(project, batch, { by, team }));
});
