import { NextResponse } from "next/server";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { deleteScreen, requireWritableProject } from "@/server/services/steps";

/** Team: soft-delete a screen (SPEC §2). Undo = `POST …/s/[key]/restore`. */
export const DELETE = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]">) => {
  await requireTeam(req);
  const { slug, key } = await params;
  const project = await requireWritableProject(slugParam(slug));
  return NextResponse.json(await deleteScreen(project, screenKeyParam(key), (await getDisplayName()) ?? "team"));
});
