import { z } from "zod";
import { groupActivity } from "@/lib/activity/group";
import { listProjectActivity } from "@/server/activity";
import { handle, parseQuery } from "@/server/http";
import { revisionedJson } from "@/server/revision";
import { slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

const querySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** ISO time: events older than this (the "Show all" pages). */
  before: z.iso.datetime({ offset: true }).optional(),
});

/** Recent activity, grouped (SPEC §8 item 8). `next` = the `before` of the next page, or null. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/activity">) => {
  const project = await requireViewableProject(slugParam((await params).slug));
  const q = parseQuery(req, querySchema);
  return revisionedJson(req, project, async () => {
    const { list, more } = await listProjectActivity(project.id, { limit: q.limit, before: q.before ? new Date(q.before) : null });
    return { groups: groupActivity(project.slug, list), next: more ? (list[list.length - 1]?.at ?? null) : null };
  }, q.before ?? "");
});
