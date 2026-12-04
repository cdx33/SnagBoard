import { NextResponse } from "next/server";
import { z } from "zod";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { startRound } from "@/server/services/rounds";
import { requireWritableProject } from "@/server/services/steps";

const bodySchema = z.object({ fromRound: z.number().int().positive() });

/** Start a new round (team only). `fromRound` = the round the caller saw, so a double click can't skip one. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/rounds">) => {
  await requireTeam(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const { fromRound } = await parseJson(req, bodySchema);
  return NextResponse.json(await startRound(project, fromRound, (await getDisplayName()) ?? "team"), { status: 201 });
});
