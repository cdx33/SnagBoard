import { handle } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";
import { getProjectMap } from "@/server/stats";

/** Compact payload for the map modal (SPEC §7): one row per screen with counts and up to 3 issue lines. 304 when unchanged. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/map">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return revisionedJson(req, project, () => getProjectMap(project));
});
