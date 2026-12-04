import { handle } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";
import { getProjectStats } from "@/server/stats";

/** Re-check progress and the screens still waiting (SPEC §8). 304 when nothing changed. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/recheck">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return revisionedJson(req, project, async () => ({ recheck: (await getProjectStats(project)).recheck }));
});
