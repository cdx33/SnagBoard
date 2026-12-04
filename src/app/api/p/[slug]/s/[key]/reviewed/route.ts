import { NextResponse } from "next/server";
import { setReviewedBodySchema } from "@/lib/step/build-shot";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { requireWritableProject, setReviewed } from "@/server/services/steps";

/** Mark a screen reviewed / not reviewed on one platform (idempotent). */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]/reviewed">) => {
  assertSameOrigin(req);
  const { slug, key } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const { reviewed, platform } = await parseJson(req, setReviewedBodySchema);
  return NextResponse.json(await setReviewed(project, screenKeyParam(key), reviewed, platform, await getDisplayName()));
});
