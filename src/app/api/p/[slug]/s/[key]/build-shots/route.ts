import { NextResponse } from "next/server";
import { parsePlatform } from "@/lib/issues/platforms";
import { addBuildShotBodySchema } from "@/lib/step/build-shot";
import { getDisplayName } from "@/server/auth/name";
import { assertSameOrigin } from "@/server/auth/request";
import { handle, parseJson } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { addBuildShot, listBuildShots, requireViewableProject, requireWritableProject } from "@/server/services/steps";

type Ctx = RouteContext<"/api/p/[slug]/s/[key]/build-shots">;

/** Build shots of a screen, newest first; `?platform=ios` = that platform's history (the first one is current). */
export const GET = handle(async (req: Request, { params }: Ctx) => {
  const { slug, key } = await params;
  const project = await requireViewableProject(slugParam(slug));
  const platform = parsePlatform(new URL(req.url).searchParams.get("platform"));
  return NextResponse.json({ buildShots: await listBuildShots(project, screenKeyParam(key), platform) });
});

/** Records a build shot the browser uploaded to storage (link holders allowed). */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  assertSameOrigin(req);
  const { slug, key } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const body = await parseJson(req, addBuildShotBodySchema);
  const shot = await addBuildShot(project, screenKeyParam(key), body, await getDisplayName());
  return NextResponse.json({ buildShot: shot }, { status: 201 });
});
