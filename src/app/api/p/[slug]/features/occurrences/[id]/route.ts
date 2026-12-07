import { NextResponse } from "next/server";
import { requireWriter } from "@/server/auth/team";
import { handle } from "@/server/http";
import { occurrenceIdParam, slugParam } from "@/server/route-params";
import { detachOccurrence } from "@/server/services/features";
import { requireWritableProject } from "@/server/services/steps";

/** Remove a feature added to a screen by hand (any link holder). Detected ones can't be removed. */
export const DELETE = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/features/occurrences/[id]">) => {
  await requireWriter(req);
  const { slug, id } = await params;
  const project = await requireWritableProject(slugParam(slug));
  await detachOccurrence(project, occurrenceIdParam(id));
  return NextResponse.json({ ok: true });
});
