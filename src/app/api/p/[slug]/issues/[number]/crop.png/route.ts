import { handle } from "@/server/http";
import { imageResponse } from "@/server/exports/response";
import { cropForIssue } from "@/server/exports/render";
import { issueNumberParam, slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** The issue's area of its target image (box, or 600×600 design px around a pin) with the marker drawn, plus 40 px padding. */
export const GET = handle(async (_req: Request, { params }: RouteContext<"/api/p/[slug]/issues/[number]/crop.png">) => {
  const { slug, number } = await params;
  const project = await requireViewableProject(slugParam(slug));
  return imageResponse(await cropForIssue(project, issueNumberParam(number)));
});
