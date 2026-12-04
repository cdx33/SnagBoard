import { NextResponse } from "next/server";
import { bulkSuggestionsBodySchema } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { requireWritableProject } from "@/server/services/steps";
import { decideSuggestionsOnScreen, undoSuggestionsOnScreen } from "@/server/services/suggestions";

/** "Reject all on this screen" (team): every suggested issue of the screen is rejected (soft-deleted). `{ undo: [12, 13] }` reverts an earlier call (Undo toast). */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]/reject-suggestions">) => {
  await requireTeam(req);
  const { slug, key } = await params;
  const project = await requireWritableProject(slugParam(slug));
  const body = await parseJson(req, bulkSuggestionsBodySchema);
  const by = (await getDisplayName()) ?? "team";
  const screenKey = screenKeyParam(key);
  if (body?.undo) return NextResponse.json({ restored: await undoSuggestionsOnScreen(project, screenKey, "reject", body.undo, by) });
  return NextResponse.json({ rejected: await decideSuggestionsOnScreen(project, screenKey, "reject", by) });
});
