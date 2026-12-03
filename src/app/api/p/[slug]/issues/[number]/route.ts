import { NextResponse } from "next/server";
import { patchIssueBodySchema, versionBodySchema } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { issueNumberParam, slugParam } from "@/server/route-params";
import { deleteIssue, getIssueWithReplies, updateIssue } from "@/server/services/issues";
import { requireViewableProject } from "@/server/services/steps";

type Ctx = RouteContext<"/api/p/[slug]/issues/[number]">;

async function target(ctx: Ctx) {
  const { slug, number } = await ctx.params;
  return { project: await requireViewableProject(slugParam(slug)), number: issueNumberParam(number) };
}

/** One issue with its replies (thread). */
export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const { project, number } = await target(ctx);
  return NextResponse.json(await getIssueWithReplies(project, number));
});

/** Edit / move / status change / restore — `version` required, 409 + `latest` on conflict. */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const { project, number } = await target(ctx);
  const body = await parseJson(req, patchIssueBodySchema);
  return NextResponse.json({ issue: await updateIssue(project, number, body, await getDisplayName()) });
});

/** Soft delete (undo = PATCH `{ version, restore: true }`). */
export const DELETE = handle(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const { project, number } = await target(ctx);
  const { version } = await parseJson(req, versionBodySchema);
  return NextResponse.json({ issue: await deleteIssue(project, number, version, await getDisplayName()) });
});
