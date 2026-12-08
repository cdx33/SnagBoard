import { handle } from "@/server/http";
import { bundleEstimate } from "@/lib/claude/bundle";
import { estimateText } from "@/lib/claude/estimate";
import { loadClaudeData, parseClaudeRequest } from "@/server/claude/export";
import { appOrigin } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** Size / token estimate of an Export for Claude with these options (SPEC §9.2), before generating it. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/claude/estimate">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const { filter, options } = parseClaudeRequest(new URL(req.url).searchParams);
  const data = await loadClaudeData(project, filter, options, { appUrl: appOrigin(req), live: false });
  const estimate = bundleEstimate(data);
  return Response.json(
    { ...estimate, text: estimateText(estimate), since: data.since, note: data.note, lastClaudeExportAt: data.lastClaudeExportAt },
    { headers: { "cache-control": "no-store" } },
  );
});
