import { handle } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { loadSharedNotes, requireViewableProject } from "@/server/services/steps";

/** The project's shared component notes (step Notes tab, SPEC §6.1). 304 when unchanged. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/design-notes">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return revisionedJson(req, project, async () => ({ shared: await loadSharedNotes(project.id) }));
});
