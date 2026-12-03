import { NextResponse } from "next/server";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { finishFirstPass } from "@/server/services/rounds";
import { requireViewableProject } from "@/server/services/steps";

/** "Finish first pass now" (team only): marks the first pass complete without reviewing every screen. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/first-pass">) => {
  await requireTeam(req);
  const project = await requireViewableProject(slugParam((await params).slug));
  return NextResponse.json(await finishFirstPass(project, (await getDisplayName()) ?? "team"));
});
