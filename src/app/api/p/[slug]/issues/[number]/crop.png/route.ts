import { handle } from "@/server/http";
import { imageResponse } from "@/server/exports/response";
import { parsePlatform } from "@/lib/issues/platforms";
import { cropForIssue } from "@/server/exports/render";
import { issueNumberParam, slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/**
 * The issue's area of its target image (box, or 600×600 design px around a pin) with the marker drawn,
 * plus 40 px padding. Cacheable, but revalidated by ETag so a moved issue never shows an old crop.
 */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues/[number]/crop.png">) => {
  const { slug, number } = await params;
  const project = await requireViewableProject(slugParam(slug));
  const crop = await cropForIssue(project, issueNumberParam(number), parsePlatform(new URL(req.url).searchParams.get("platform")));
  const headers = { etag: crop.etag, "cache-control": "public, no-cache" };
  if (req.headers.get("if-none-match") === crop.etag) return new Response(null, { status: 304, headers });
  return imageResponse(await crop.render(), headers);
});
