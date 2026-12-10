import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { projectIdParam } from "@/server/route-params";
import { continueDuplicate } from "@/server/services/duplicate";

export const maxDuration = 60;

/** Duplicate project, stage 2 (team): `id` is the NEW project. Copies files for ~20 s; call again until `done`. Safe to repeat. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/projects/[id]/copy">) => {
  await requireTeam(req);
  const id = projectIdParam((await params).id);
  return NextResponse.json({ copy: await continueDuplicate(id) });
});
