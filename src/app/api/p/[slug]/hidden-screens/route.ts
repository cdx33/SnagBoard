import { NextResponse } from "next/server";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { listHiddenScreens } from "@/server/services/screen-duplicates";
import { requireViewableProject } from "@/server/services/steps";

/** Hidden duplicate screens (SPEC §6.3): map popover, dashboard card. */
export const GET = handle(async (_req: Request, { params }: RouteContext<"/api/p/[slug]/hidden-screens">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return NextResponse.json({ hidden: await listHiddenScreens(project.id) }, { headers: { "cache-control": "no-store" } });
});
