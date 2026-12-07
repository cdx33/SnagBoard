import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { projectIdParam } from "@/server/route-params";
import { finishImport } from "@/server/services/import";

export const maxDuration = 60;

/** All planned screens registered → `status = ready`. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/projects/[id]/finish">) => {
  await requireTeam(req);
  return NextResponse.json(await finishImport(projectIdParam((await params).id)));
});
