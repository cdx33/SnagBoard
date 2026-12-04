import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { requireWritableProject, restoreScreen } from "@/server/services/steps";

/** Team: undo a screen delete. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]/restore">) => {
  await requireTeam(req);
  const { slug, key } = await params;
  const project = await requireWritableProject(slugParam(slug));
  return NextResponse.json({ screen: await restoreScreen(project, screenKeyParam(key)) });
});
