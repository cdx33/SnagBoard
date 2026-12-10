import { NextResponse } from "next/server";
import { projectFilePrefix } from "@/lib/import/schemas";
import { refreshDesignBodySchema } from "@/lib/features/schemas";
import { requireTeam } from "@/server/auth/team";
import { ApiError, handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { refreshDesignData } from "@/server/services/features";
import { requireWritableProject } from "@/server/services/steps";
import { getStorage } from "@/server/storage";

export const maxDuration = 60;

/**
 * Refresh design data (team, SPEC §10): new annotations (and optionally images) for screens whose key matches,
 * uploaded first to revision paths. Issues, build shots and reviews are untouched. Then detection re-runs.
 */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/design-data">) => {
  await requireTeam(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const { screens } = await parseJson(req, refreshDesignBodySchema, 4 * 1024 * 1024);
  const prefix = getStorage().publicUrl(projectFilePrefix(project.id));
  const urls = screens.flatMap((s) => [s.annotationsUrl, s.image?.url, s.thumb?.url].filter((u): u is string => Boolean(u)));
  if (urls.some((u) => !u.startsWith(prefix))) throw new ApiError("forbidden", "Files must be uploaded to this project first.");
  return NextResponse.json(await refreshDesignData(project, screens));
});
