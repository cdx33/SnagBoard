import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { detectFeatures } from "@/server/services/features";
import { requireWritableProject } from "@/server/services/steps";

export const maxDuration = 60;

/** Re-detect features (team, SPEC §8.3): replaces auto occurrences; statuses, ticks, notes and manual ones stay. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/features/detect">) => {
  await requireTeam(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  return NextResponse.json({ summary: await detectFeatures(project) });
});
