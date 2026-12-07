import { NextResponse } from "next/server";
import { patchProjectFeatureBodySchema } from "@/lib/features/schemas";
import { getDisplayName } from "@/server/auth/name";
import { requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { featureIdParam, slugParam } from "@/server/route-params";
import { setFeatureState, setFeatureStatus, updateProjectFeature } from "@/server/services/features";
import { requireWritableProject } from "@/server/services/steps";

/**
 * One feature of the project (any link holder, SPEC §8.1): `{platform, status}` sets the status, `{platform, state,
 * checked}` ticks a state (both idempotent, last write wins), `{version, notes?, assignee?}` edits (409 with `latest`).
 */
export const PATCH = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/features/[featureId]">) => {
  await requireWriter(req);
  const { slug, featureId: rawId } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const featureId = featureIdParam(rawId);
  const body = await parseJson(req, patchProjectFeatureBodySchema);
  const by = (await getDisplayName()) ?? "Someone";
  if ("status" in body) {
    await setFeatureStatus(project, featureId, body.platform, body.status, by);
    return NextResponse.json({ ok: true });
  }
  if ("state" in body) {
    await setFeatureState(project, featureId, body.platform, body.state, body.checked, by);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json(await updateProjectFeature(project, featureId, body));
});
