import { handle } from "@/server/http";
import { buildExportJson } from "@/lib/exports/json";
import { loadExportData } from "@/server/exports/data";
import { parseExportFilter } from "@/server/exports/query";
import { appOrigin, textResponse } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** Full machine-readable dump (`snag-export@1`). Same filters as the Markdown report. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/export.json">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const filter = parseExportFilter(new URL(req.url).searchParams);
  const data = await loadExportData(project, filter, { appUrl: appOrigin(req), specs: true });
  return textResponse(`${JSON.stringify(buildExportJson(data), null, 2)}\n`, "application/json", `snag-export-${project.slug}.json`);
});
