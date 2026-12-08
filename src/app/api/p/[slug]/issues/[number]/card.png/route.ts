import { handle } from "@/server/http";
import { parsePlatform } from "@/lib/issues/platforms";
import { cardForIssue } from "@/server/claude/export";
import { appOrigin, imageResponse } from "@/server/exports/response";
import { issueNumberParam, slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** Issue card (SPEC §9.2): design and build crops side by side, marker on both, caption. `?platform=` picks the build side. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues/[number]/card.png">) => {
  const { slug, number } = await params;
  const project = await requireViewableProject(slugParam(slug));
  const card = await cardForIssue(project, issueNumberParam(number), parsePlatform(new URL(req.url).searchParams.get("platform")), appOrigin(req));
  const headers = { etag: card.etag, "cache-control": "public, no-cache" };
  if (req.headers.get("if-none-match") === card.etag) return new Response(null, { status: 304, headers });
  return imageResponse(await card.render(), headers);
});
