import { NextResponse } from "next/server";
import { LIMITS } from "@shared/constants";
import { registerScreensBodySchema } from "@/lib/import/schemas";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { projectIdParam } from "@/server/route-params";
import { registerScreens } from "@/server/services/import";

/** Batch-register uploaded screens (≤ 2.5 MB JSON per request), upsert by `(projectId, key)`. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/projects/[id]/screens">) => {
  await requireTeam(req);
  const id = projectIdParam((await params).id);
  const { screens } = await parseJson(req, registerScreensBodySchema, LIMITS.registerBatchBytes);
  return NextResponse.json(await registerScreens(id, screens));
});
