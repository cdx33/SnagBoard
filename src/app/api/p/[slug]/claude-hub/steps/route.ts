import { NextResponse } from "next/server";
import { z } from "zod";
import { SETUP_STEPS } from "@shared/claude-setup";
import { getDisplayName } from "@/server/auth/name";
import { getTeam, requireWriter } from "@/server/auth/team";
import { appOrigin } from "@/server/exports/response";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { getClaudeHubState, setSetupStep } from "@/server/services/claude-hub";
import { requireViewableProject } from "@/server/services/steps";

const bodySchema = z.object({ step: z.enum(SETUP_STEPS), done: z.boolean() });

/** Tick or untick one Set up Claude step (any link holder; same origin). */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/claude-hub/steps">) => {
  await requireWriter(req);
  const project = await requireViewableProject(slugParam((await params).slug));
  const { step, done } = await parseJson(req, bodySchema);
  await setSetupStep(project, step, done, (await getDisplayName()) ?? "someone");
  return NextResponse.json(await getClaudeHubState(project, { appUrl: appOrigin(req), isTeam: await getTeam() }), { headers: { "cache-control": "no-store" } });
});
