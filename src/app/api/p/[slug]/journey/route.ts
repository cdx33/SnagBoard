import { NextResponse } from "next/server";
import { z } from "zod";
import { JOURNEY_MARKS } from "@/lib/journey/types";
import { getDisplayName } from "@/server/auth/name";
import { getTeam, requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { getJourney } from "@/server/journey";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { markJourney } from "@/server/services/journey";
import { requireViewableProject, requireWritableProject } from "@/server/services/steps";

type Ctx = RouteContext<"/api/p/[slug]/journey">;

/** The project journey + next step (SPEC §8.4) for the step view's top bar and banner. 304 when nothing changed. */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const project = await requireViewableProject(slugParam((await ctx.params).slug));
  const isTeam = await getTeam();
  return revisionedJson(req, project, () => getJourney(project, { isTeam }), isTeam ? "team" : "link");
});

const bodySchema = z.object({ mark: z.enum(JOURNEY_MARKS), undo: z.boolean().optional() });

/** Skip / Mark done (Features), Mark handed off (current round), or undo one (link holder). */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await ctx.params).slug));
  const { mark, undo } = await parseJson(req, bodySchema);
  return NextResponse.json({ marks: await markJourney(project, mark, undo === true, await getDisplayName()) });
});
