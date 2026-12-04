import { NextResponse } from "next/server";
import { recordSendBodySchema } from "@/lib/send/types";
import { getDisplayName } from "@/server/auth/name";
import { requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { recordSend } from "@/server/send/sends";
import { getSendTemplate } from "@/server/send/templates";
import { requireWritableProject } from "@/server/services/steps";

/**
 * Record a send (SPEC §9.1): `{ template, numbers }`. Handoff templates set `lastSentAt`/`lastSentTo` on those issues
 * and log `issues_sent`; summaries record nothing (`recorded: 0`). Not an edit: versions don't change.
 */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/sends">) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const body = await parseJson(req, recordSendBodySchema);
  const template = await getSendTemplate(body.template);
  return NextResponse.json(await recordSend(project, template, body.numbers, await getDisplayName()));
});
