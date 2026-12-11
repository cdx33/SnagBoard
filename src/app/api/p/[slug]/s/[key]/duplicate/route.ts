import { NextResponse } from "next/server";
import { markDuplicateBodySchema } from "@/lib/step/duplicates";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { markScreenDuplicate } from "@/server/services/screen-duplicates";
import { requireWritableProject } from "@/server/services/steps";

/** Mark screen as duplicate (SPEC §6.3): any link holder; `{original, note?, moveIssues}`. Undo = `…/unhide` with `undoMove`. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]/duplicate">) => {
  assertSameOrigin(req);
  const { slug, key } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const body = await parseJson(req, markDuplicateBodySchema);
  return NextResponse.json(await markScreenDuplicate(project, screenKeyParam(key), body, await getDisplayName()));
});
