import { handle } from "@/server/http";
import { renderFeatures } from "@/lib/exports/features";
import { loadFeaturesExport } from "@/server/exports/data";
import { appOrigin, textResponse } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** Feature checklist (`snag-features@1`, PACKAGE-FORMAT §2.3): status and states per feature and platform. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/features.md">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const data = await loadFeaturesExport(project, appOrigin(req));
  return textResponse(renderFeatures(data), "text/markdown", `snag-features-${project.slug}.md`);
});
