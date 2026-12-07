import { NextResponse } from "next/server";
import { addProjectFeatureBodySchema } from "@/lib/features/schemas";
import { requireWriter } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { addProjectFeature, listProjectFeatures } from "@/server/services/features";
import { requireViewableProject, requireWritableProject } from "@/server/services/steps";

/** The project's features checklist (SPEC §8.1): features, occurrences, linked issues, picker options. 304 when unchanged. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/features">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  return revisionedJson(req, project, async () => listProjectFeatures(project));
});

/** Add a catalogue feature to the project (any link holder). Idempotent. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/features">) => {
  await requireWriter(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const { featureId } = await parseJson(req, addProjectFeatureBodySchema);
  await addProjectFeature(project, featureId);
  return NextResponse.json(await listProjectFeatures(project));
});
