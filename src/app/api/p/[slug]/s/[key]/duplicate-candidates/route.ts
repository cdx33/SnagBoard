import { NextResponse } from "next/server";
import { handle } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { duplicateCandidates } from "@/server/services/screen-duplicates";
import { requireViewableProject } from "@/server/services/steps";

/** The Mark-as-duplicate dialog's list: other visible screens (suggested first) and this screen's live issues. */
export const GET = handle(async (_req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]/duplicate-candidates">) => {
  const { slug, key } = await params;
  const project = await requireViewableProject(slugParam(slug));
  return NextResponse.json(await duplicateCandidates(project, screenKeyParam(key)), { headers: { "cache-control": "no-store" } });
});
