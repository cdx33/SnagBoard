import { handle } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** The project's change fingerprint: the dashboard re-renders only when it moves (SPEC §3 polling). */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/revision">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return revisionedJson(req, project, async (revision) => ({ revision }));
});
