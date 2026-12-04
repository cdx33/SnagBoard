import { NextResponse } from "next/server";
import { handle } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { listSendTemplates, templateInfo } from "@/server/send/templates";
import { requireViewableProject } from "@/server/services/steps";

/** The Send to… templates (SPEC §9.1): id, title, description, data kind, track, onlyNew default. */
export const GET = handle(async (_req: Request, { params }: RouteContext<"/api/p/[slug]/send/templates">) => {
  await requireViewableProject(slugParam((await params).slug));
  return NextResponse.json({ templates: (await listSendTemplates()).map(templateInfo) });
});
