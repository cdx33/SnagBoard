import { handle } from "@/server/http";
import { claudeBundle } from "@/lib/claude/bundle";
import { loadClaudeData, parseClaudeRequest } from "@/server/claude/export";
import { appOrigin } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** The live link's data as JSON (`snag-claude-export@1`, Compact, cards as URLs; SPEC §9.2). Cached 60 s. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/claude.json">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const { filter, options } = parseClaudeRequest(new URL(req.url).searchParams);
  const data = await loadClaudeData(project, filter, options, { appUrl: appOrigin(req), live: true });
  return new Response(claudeBundle(data).texts.get("data.json"), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" },
  });
});
