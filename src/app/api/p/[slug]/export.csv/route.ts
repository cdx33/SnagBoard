import { handle } from "@/server/http";
import { renderCsv } from "@/lib/exports/csv";
import { loadExportData } from "@/server/exports/data";
import { parseExportFilter } from "@/server/exports/query";
import { appOrigin, textResponse } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** Jira CSV (UTF-8 with BOM). Same filters as the Markdown report. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/export.csv">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const filter = parseExportFilter(new URL(req.url).searchParams);
  const data = await loadExportData(project, filter, { appUrl: appOrigin(req), specs: true });
  return textResponse(renderCsv(data), "text/csv", `snag-issues-${project.slug}.csv`, "attachment");
});
