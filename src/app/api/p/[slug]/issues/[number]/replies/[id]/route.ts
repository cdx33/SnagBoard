import { NextResponse } from "next/server";
import { restoreBodySchema } from "@/lib/issues/schemas";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { issueNumberParam, replyIdParam, slugParam } from "@/server/route-params";
import { setReplyDeleted } from "@/server/services/issues";
import { requireWritableProject } from "@/server/services/steps";

type Ctx = RouteContext<"/api/p/[slug]/issues/[number]/replies/[id]">;

async function target(ctx: Ctx) {
  const { slug, number, id } = await ctx.params;
  return { project: await requireWritableProject(slugParam(slug)), number: issueNumberParam(number), id: replyIdParam(id) };
}

/** Soft-delete a reply. */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const { project, number, id } = await target(ctx);
  return NextResponse.json({ reply: await setReplyDeleted(project, number, id, true) });
});

/** Undo a reply delete: `{ restore: true }`. */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const { project, number, id } = await target(ctx);
  await parseJson(req, restoreBodySchema);
  return NextResponse.json({ reply: await setReplyDeleted(project, number, id, false) });
});
