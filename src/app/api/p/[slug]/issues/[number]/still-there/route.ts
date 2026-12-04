import { NextResponse } from "next/server";
import { stillThereBodySchema } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { issueNumberParam, slugParam } from "@/server/route-params";
import { confirmStillThere } from "@/server/services/issues";
import { requireWritableProject } from "@/server/services/steps";

/** Re-check: the issue is still there on a platform in the current round. Any link holder. ("Fixed" = PATCH status resolved.) */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues/[number]/still-there">) => {
  assertSameOrigin(req);
  const { slug, number } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const { version, platform } = await parseJson(req, stillThereBodySchema);
  return NextResponse.json({ issue: await confirmStillThere(project, issueNumberParam(number), version, platform, await getDisplayName()) });
});
