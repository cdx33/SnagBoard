import { NextResponse } from "next/server";
import { jiraKeysBodySchema } from "@/lib/issues/schemas";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { slugParam } from "@/server/route-params";
import { setJiraKeys } from "@/server/services/issues";
import { requireWritableProject } from "@/server/services/steps";

/** Set or clear Jira keys for many issues (team): `{ "keys": { "12": "ABC-123", "13": null } }`. Unknown numbers come back in `missing`. */
export const POST = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/jira-keys">) => {
  await requireTeam(req);
  const project = await requireWritableProject(slugParam((await params).slug));
  const { keys } = await parseJson(req, jiraKeysBodySchema);
  return NextResponse.json(await setJiraKeys(project, keys, (await getDisplayName()) ?? "team"));
});
