import { NextResponse } from "next/server";
import { attachOccurrenceBodySchema } from "@/lib/features/schemas";
import { getDisplayName } from "@/server/auth/name";
import { requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { attachToScreen } from "@/server/services/features";
import { requireWritableProject } from "@/server/services/steps";

/** "+ Feature" on a step (any link holder): a manual whole-screen occurrence. Idempotent. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/features/occurrences">) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const { featureId, screenKey } = await parseJson(req, attachOccurrenceBodySchema);
  const occurrence = await attachToScreen(project, featureId, screenKey, (await getDisplayName()) ?? "Someone");
  return NextResponse.json({ occurrence }, { status: 201 });
});
