import { parsePlatform, pickPlatform } from "@/lib/issues/platforms";
import { handle } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { orderedPlatforms, requireViewableProject } from "@/server/services/steps";
import { getProjectMap } from "@/server/stats";

/**
 * Compact payload for the map modal (SPEC §7): one row per screen with counts and up to 3 issue lines on the
 * shown platform (`?platform=`), reviewed / build shot per platform. 304 when unchanged.
 */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/map">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const platform = pickPlatform(orderedPlatforms(project.platforms), parsePlatform(new URL(req.url).searchParams.get("platform")));
  return revisionedJson(req, project, () => getProjectMap(project, platform), platform);
});
