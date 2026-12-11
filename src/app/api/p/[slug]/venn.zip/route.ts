import { parseVennOptions } from "@/lib/send/venn-options";
import { zipStream } from "@/server/claude/zip-stream";
import { parseExportFilter } from "@/server/exports/query";
import { appOrigin } from "@/server/exports/response";
import { ApiError, handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";
import { vennZip, vennZipName } from "@/server/venn/zip";

export const maxDuration = 120;

/**
 * Fix with Venn proposal → Download (SPEC §9.1, B19): `tasks.md` + the issue card(s) per issue, for the export filters
 * given (usually `numbers=`) and the dialog's options (`vennPlatform`, `figma`, `issueLink`, `compare`, `submit`, `store`).
 * Records nothing: the dialog posts to `/sends` after the download starts.
 */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/venn.zip">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const search = new URL(req.url).searchParams;
  let venn;
  try {
    venn = parseVennOptions(search);
  } catch {
    throw new ApiError("bad_request", "store / compare: use Venn store keys like sculpted-uat.");
  }
  const zip = await vennZip(project, parseExportFilter(search), appOrigin(req), venn);
  return new Response(zipStream(zip.entries, zip.at), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${vennZipName(project.slug, zip.at)}"`,
      "x-snag-numbers": zip.numbers.join(","),
      "cache-control": "no-store",
    },
  });
});
