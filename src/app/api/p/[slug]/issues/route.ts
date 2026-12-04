import { NextResponse } from "next/server";
import { createIssueBodySchema, listIssuesQuerySchema, searchParamsObject } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { ApiError, handle, parseJson } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { createIssue, listIssues } from "@/server/services/issues";
import { requireViewableProject, requireWritableProject } from "@/server/services/steps";

/** List a project's issues (filters: screen, status, severity, category, round, source, hasJira). */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues">) => {
  const { slug } = await params;
  const project = await requireViewableProject(slugParam(slug));
  const parsed = listIssuesQuerySchema.safeParse(searchParamsObject(new URL(req.url).searchParams));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiError("bad_request", `${first?.path.join(".") ?? "query"}: ${first?.message ?? "Invalid filter."}`);
  }
  return revisionedJson(req, project, async () => ({ issues: await listIssues(project, parsed.data) }));
});

/** Create a human issue (status open, next number). */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues">) => {
  assertSameOrigin(req);
  const { slug } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const body = await parseJson(req, createIssueBodySchema);
  const issue = await createIssue(project, body, await getDisplayName());
  return NextResponse.json({ issue }, { status: 201 });
});
