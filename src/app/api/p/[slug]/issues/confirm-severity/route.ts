import { NextResponse } from "next/server";
import { confirmSeverityBodySchema } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { confirmSeverities } from "@/server/services/issues";
import { requireWritableProject } from "@/server/services/steps";

/** B13 bulk "Confirm severity" on a selection (link holder, SPEC §2). Answers the numbers it confirmed. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/issues/confirm-severity">) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const { numbers } = await parseJson(req, confirmSeverityBodySchema);
  return NextResponse.json({ confirmed: await confirmSeverities(project, numbers, await getDisplayName()) });
});
