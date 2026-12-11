import { NextResponse } from "next/server";
import { unhideBodySchema } from "@/lib/step/duplicates";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { unhideScreen } from "@/server/services/screen-duplicates";
import { requireWritableProject } from "@/server/services/steps";

/** Unhide a duplicate screen (SPEC §6.3). Moved issues stay moved unless `undoMove` (the Undo toast). */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]/unhide">) => {
  assertSameOrigin(req);
  const { slug, key } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const { undoMove } = await parseJson(req, unhideBodySchema);
  return NextResponse.json(await unhideScreen(project, screenKeyParam(key), { undoMove }, await getDisplayName()));
});
