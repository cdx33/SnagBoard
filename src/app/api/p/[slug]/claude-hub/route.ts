import { NextResponse } from "next/server";
import { z } from "zod";
import { getTeam, requireTeam } from "@/server/auth/team";
import { appOrigin } from "@/server/exports/response";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { getClaudeHubState, setHubAccess } from "@/server/services/claude-hub";
import { requireViewableProject } from "@/server/services/steps";

/** Set up Claude project (SPEC §8.7): the hub key state, wizard ticks and baseline. The hub URL is for the team only. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/claude-hub">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const state = await getClaudeHubState(project, { appUrl: appOrigin(req), isTeam: await getTeam() });
  return NextResponse.json(state, { headers: { "cache-control": "no-store" } });
});

const bodySchema = z.object({ action: z.enum(["enable", "disable", "rotate"]) });

/** Team: enable / disable / rotate the Claude key. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/claude-hub">) => {
  await requireTeam(req);
  const project = await requireViewableProject(slugParam((await params).slug));
  const { action } = await parseJson(req, bodySchema);
  await setHubAccess(project, action);
  return NextResponse.json(await getClaudeHubState(project, { appUrl: appOrigin(req), isTeam: true }), { headers: { "cache-control": "no-store" } });
});
