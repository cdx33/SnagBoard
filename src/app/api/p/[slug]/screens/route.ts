import { handle } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { listStepScreens, requireViewableProject } from "@/server/services/steps";

/** Screen list for the step view's polling (reviewed flags, current build shots) + hidden duplicates (B17). 304 when unchanged. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/screens">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return revisionedJson(req, project, async () => {
    const [screens, hidden] = await Promise.all([listStepScreens(project.id), listStepScreens(project.id, { hidden: true })]);
    return { screens, hidden };
  });
});
