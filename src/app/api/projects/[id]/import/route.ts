import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { projectIdParam } from "@/server/route-params";
import { getImportState } from "@/server/services/import";

/** Import state for resume: project, stored plan, screens already registered. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/projects/[id]/import">) => {
  await requireTeam(req);
  return NextResponse.json(await getImportState(projectIdParam((await params).id)));
});
