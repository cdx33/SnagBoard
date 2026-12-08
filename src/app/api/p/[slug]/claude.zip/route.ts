import { handle } from "@/server/http";
import { claudeBundle, claudeZipName } from "@/lib/claude/bundle";
import { claudeZipEntries, loadClaudeData, parseClaudeRequest } from "@/server/claude/export";
import { markClaudeExport } from "@/server/claude/data";
import { zipStream } from "@/server/claude/zip-stream";
import { appOrigin } from "@/server/exports/response";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** Long ZIPs (many cards) keep streaming up to 5 minutes. */
export const maxDuration = 300;

/** Export for Claude ZIP (SPEC §9.2): text files first, then issue cards, then full screens — streamed as they are made. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/claude.zip">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const { filter, options } = parseClaudeRequest(new URL(req.url).searchParams);
  const data = await loadClaudeData(project, filter, options, { appUrl: appOrigin(req), live: false });
  const bundle = claudeBundle(data);
  await markClaudeExport(project, data.data.exportedAt);
  return new Response(zipStream(claudeZipEntries(data, bundle), data.data.exportedAt), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${claudeZipName(project.name, data.data.exportedAt)}"`,
      "cache-control": "no-store",
    },
  });
});
