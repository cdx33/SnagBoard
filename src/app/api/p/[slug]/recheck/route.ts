import { NextResponse } from "next/server";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";
import { getProjectStats } from "@/server/stats";

/** Re-check progress and the screens still waiting (SPEC §8). */
export const GET = handle(async (_req: Request, { params }: RouteContext<"/api/p/[slug]/recheck">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return NextResponse.json({ recheck: (await getProjectStats(project)).recheck }, { headers: { "cache-control": "no-store" } });
});
