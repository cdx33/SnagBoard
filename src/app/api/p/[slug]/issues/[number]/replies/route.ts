import { NextResponse } from "next/server";
import { replyBodySchema } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { issueNumberParam, slugParam } from "@/server/route-params";
import { addReply } from "@/server/services/issues";
import { requireWritableProject } from "@/server/services/steps";

/** Add a reply to an issue's thread. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues/[number]/replies">) => {
  assertSameOrigin(req);
  const { slug, number } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const { body } = await parseJson(req, replyBodySchema);
  const reply = await addReply(project, issueNumberParam(number), body, await getDisplayName());
  return NextResponse.json({ reply }, { status: 201 });
});
