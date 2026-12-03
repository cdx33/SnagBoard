import { NextResponse } from "next/server";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { listStepScreens, requireViewableProject } from "@/server/services/steps";

/** Light screen list for the step view's polling (reviewed flags, current build shots). */
export const GET = handle(async (_req: Request, { params }: RouteContext<"/api/p/[slug]/screens">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return NextResponse.json({ screens: await listStepScreens(project.id) });
});
