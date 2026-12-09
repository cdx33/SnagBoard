import { handle } from "@/server/http";
import { getIssueTimeline } from "@/server/issue-timeline";
import { revisionedJson } from "@/server/revision";
import { issueNumberParam, slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

/** The issue's progress timeline (SPEC §6.2), from events. 304 when nothing in the project changed. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues/[number]/timeline">) => {
  const { slug, number } = await params;
  const project = await requireViewableProject(slugParam(slug));
  const n = issueNumberParam(number);
  return revisionedJson(req, project, async () => ({ steps: await getIssueTimeline(project, n) }));
});
