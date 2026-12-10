import { NextResponse } from "next/server";
import { duplicateBodySchema } from "@/lib/duplicate/schemas";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { projectIdParam } from "@/server/route-params";
import { startDuplicate } from "@/server/services/duplicate";

export const maxDuration = 60;

/** Duplicate project, stage 1 (team): copies the database rows into a new project; its files follow via `…/copy`. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/projects/[id]/duplicate">) => {
  await requireTeam(req);
  const id = projectIdParam((await params).id);
  const body = await parseJson(req, duplicateBodySchema);
  return NextResponse.json({ copy: await startDuplicate(id, body, await getDisplayName()) }, { status: 201 });
});
