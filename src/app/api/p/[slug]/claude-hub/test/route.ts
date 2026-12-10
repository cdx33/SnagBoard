import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { appOrigin } from "@/server/exports/response";
import { handle } from "@/server/http";
import { testHub } from "@/server/hub/diagnose";
import { slugParam } from "@/server/route-params";
import { getClaudeHubState } from "@/server/services/claude-hub";
import { requireViewableProject } from "@/server/services/steps";

/** Team: test the hub the way Claude's fetcher would load it (robots.txt for Claude-User, non-browser user agent). */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/claude-hub/test">) => {
  await requireTeam(req);
  const project = await requireViewableProject(slugParam((await params).slug));
  const origin = appOrigin(req);
  const state = await getClaudeHubState(project, { appUrl: origin, isTeam: true });
  if (!state.enabled || !state.url) return NextResponse.json({ ok: false, message: "The live hub is off. Turn it on first." }, { headers: { "cache-control": "no-store" } });
  return NextResponse.json(await testHub(origin, state.url), { headers: { "cache-control": "no-store" } });
});
