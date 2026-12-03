import { NextResponse } from "next/server";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";
import { getProjectMap } from "@/server/stats";

/** Compact payload for the map modal (SPEC §7): one row per screen with counts and up to 3 issue lines. */
export const GET = handle(async (_req: Request, { params }: RouteContext<"/api/p/[slug]/map">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return NextResponse.json(await getProjectMap(project), { headers: { "cache-control": "no-store" } });
});
