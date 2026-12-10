import { getTeam } from "@/server/auth/team";
import { cursorZip, cursorZipName } from "@/server/cursor/zip";
import { zipStream } from "@/server/claude/zip-stream";
import { parseExportFilter } from "@/server/exports/query";
import { appOrigin } from "@/server/exports/response";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { hubIssueLinker } from "@/server/services/claude-hub";
import { requireViewableProject } from "@/server/services/steps";

export const maxDuration = 120;

/**
 * Fix in Cursor → Download (SPEC §9.1): `tasks.md` + `SNAG-n.png` per issue, for the export filters given (usually
 * `numbers=`). Records nothing: the dialog posts to `/sends` after the download starts.
 */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/cursor.zip">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const appUrl = appOrigin(req);
  const filter = parseExportFilter(new URL(req.url).searchParams);
  const zip = await cursorZip(project, filter, appUrl, await hubIssueLinker(project, appUrl, await getTeam()));
  return new Response(zipStream(zip.entries, zip.at), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${cursorZipName(project.slug, zip.at)}"`,
      "x-snag-numbers": zip.numbers.join(","),
      "cache-control": "no-store",
    },
  });
});
