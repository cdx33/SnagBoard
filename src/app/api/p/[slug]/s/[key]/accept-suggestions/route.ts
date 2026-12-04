import { NextResponse } from "next/server";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";
import { acceptSuggestionsOnScreen } from "@/server/services/suggestions";

/** "Accept all on this screen" (team): every suggested issue of the screen becomes open. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]/accept-suggestions">) => {
  await requireTeam(req);
  const { slug, key } = await params;
  const project = await requireViewableProject(slugParam(slug));
  const accepted = await acceptSuggestionsOnScreen(project, screenKeyParam(key), (await getDisplayName()) ?? "team");
  return NextResponse.json({ accepted });
});
