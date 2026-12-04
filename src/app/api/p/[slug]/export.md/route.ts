import { handle } from "@/server/http";
import { renderReport } from "@/lib/exports/report";
import { loadExportData } from "@/server/exports/data";
import { parseExportFilter } from "@/server/exports/query";
import { appOrigin, textResponse } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** Markdown snag report (`snag-report@1`). Filters: status (default open), severity, category, round, source, hasJira. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/export.md">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const filter = parseExportFilter(new URL(req.url).searchParams);
  const data = await loadExportData(project, filter, { appUrl: appOrigin(req), specs: true });
  return textResponse(renderReport(data), "text/markdown", `snag-report-${project.slug}.md`);
});
