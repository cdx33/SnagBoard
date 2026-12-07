import { NextResponse } from "next/server";
import { patchBuildShotBodySchema } from "@/lib/step/build-shot";
import { assertSameOrigin } from "@/server/auth/request";
import { ApiError, handle, parseJson } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { requireWritableProject, setBuildShotOverlay } from "@/server/services/steps";

type Ctx = RouteContext<"/api/p/[slug]/s/[key]/build-shots/[id]">;

/** Overlay Align (SPEC §6.1): `{ overlay: {dx, dy, scale} | null }`. Link holders allowed. */
export const PATCH = handle(async (req: Request, { params }: Ctx) => {
  assertSameOrigin(req);
  const { slug, key, id } = await params;
  if (!/^[\w-]{1,64}$/.test(id)) throw new ApiError("bad_request", "Unknown build shot.");
  const project = await requireWritableProject(slugParam(slug));
  const body = await parseJson(req, patchBuildShotBodySchema);
  return NextResponse.json({ buildShot: await setBuildShotOverlay(project, screenKeyParam(key), id, body) });
});
