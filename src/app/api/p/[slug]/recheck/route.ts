import { parsePlatform, pickPlatform } from "@/lib/issues/platforms";
import { handle } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { orderedPlatforms, requireViewableProject } from "@/server/services/steps";
import { getProjectStats } from "@/server/stats";

/** Re-check progress on one platform (`?platform=`, default the first) and its screens still waiting (SPEC §8). 304 when unchanged. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/recheck">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const platform = pickPlatform(orderedPlatforms(project.platforms), parsePlatform(new URL(req.url).searchParams.get("platform")));
  return revisionedJson(req, project, async () => ({ recheck: (await getProjectStats(project, platform)).recheck[platform] }), platform);
});
