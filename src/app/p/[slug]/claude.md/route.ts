import { handle } from "@/server/http";
import { renderLiveMarkdown } from "@/lib/claude/bundle";
import { loadClaudeData, parseClaudeRequest } from "@/server/claude/export";
import { appOrigin } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/**
 * Live link for Claude (SPEC §9.2): README + overview + compact issues + last 7 days of activity, card URLs only.
 * Same filters as the exports (default status=open). Cached 60 s.
 */
export const GET = handle(async (req: Request, { params }: RouteContext<"/p/[slug]/claude.md">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const { filter, options } = parseClaudeRequest(new URL(req.url).searchParams);
  const data = await loadClaudeData(project, filter, options, { appUrl: appOrigin(req), live: true });
  return new Response(renderLiveMarkdown(data), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `inline; filename="snag-claude-${project.slug}.md"`,
      "cache-control": "public, max-age=60",
    },
  });
});
