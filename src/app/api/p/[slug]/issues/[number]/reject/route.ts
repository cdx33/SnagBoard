import { NextResponse } from "next/server";
import { versionBodySchema } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { issueNumberParam, slugParam } from "@/server/route-params";
import { rejectIssue } from "@/server/services/issues";
import { requireViewableProject } from "@/server/services/steps";

/** Reject a suggested issue (→ soft-deleted). Any link holder. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues/[number]/reject">) => {
  assertSameOrigin(req);
  const { slug, number } = await params;
  const project = await requireViewableProject(slugParam(slug));
  const { version } = await parseJson(req, versionBodySchema);
  return NextResponse.json({ issue: await rejectIssue(project, issueNumberParam(number), version, await getDisplayName()) });
});
