import { NextResponse } from "next/server";
import { deleteProjectBodySchema, updateProjectBodySchema } from "@/lib/import/schemas";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { projectIdParam } from "@/server/route-params";
import { deleteProject, updateProject } from "@/server/services/projects";

/** Rename / archive / restore (team). */
export const PATCH = handle(async (req: Request, { params }: RouteContext<"/api/projects/[id]">) => {
  await requireTeam(req);
  const id = projectIdParam((await params).id);
  const body = await parseJson(req, updateProjectBodySchema);
  return NextResponse.json({ project: await updateProject(id, body) });
});

/** Permanent delete (team): body `{ confirmName }` must match the project name. */
export const DELETE = handle(async (req: Request, { params }: RouteContext<"/api/projects/[id]">) => {
  await requireTeam(req);
  const id = projectIdParam((await params).id);
  const { confirmName } = await parseJson(req, deleteProjectBodySchema);
  await deleteProject(id, confirmName);
  return NextResponse.json({ ok: true });
});
