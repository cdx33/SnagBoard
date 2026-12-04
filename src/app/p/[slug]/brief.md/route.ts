import { handle } from "@/server/http";
import { renderBrief } from "@/lib/exports/brief";
import { loadExportData } from "@/server/exports/data";
import { parseExportFilter } from "@/server/exports/query";
import { appOrigin, textResponse } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** Data-only brief for AI tools (SPEC §9): facts, counts, per-screen URLs and issues. Same filters as the exports. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/p/[slug]/brief.md">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const filter = parseExportFilter(new URL(req.url).searchParams);
  const data = await loadExportData(project, filter, { appUrl: appOrigin(req), specs: false });
  return textResponse(renderBrief(data), "text/markdown", `snag-brief-${project.slug}.md`);
});
