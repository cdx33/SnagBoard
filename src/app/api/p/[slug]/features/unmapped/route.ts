import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { listUnmapped } from "@/server/services/features";
import { requireViewableProject } from "@/server/services/steps";

export const maxDuration = 60;

/** Unmapped component names of the project right now (team, SPEC §8.3). Reads every annotation file. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/features/unmapped">) => {
  await requireTeam(req);
  const project = await requireViewableProject(slugParam((await params).slug));
  return NextResponse.json(await listUnmapped(project));
});
