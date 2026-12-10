import { NextResponse } from "next/server";
import { patchCatalogueBodySchema } from "@/lib/features/schemas";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { featureIdParam } from "@/server/route-params";
import { addRule, addState, updateFeature } from "@/server/services/catalogue";

/** Edit a catalogue feature (versioned, 409 with `latest`) add a match rule (`{ addRule }`, Map to existing) or a state (`{ addState }`, From the design). Team. */
export const PATCH = handle(async (req: Request, { params }: RouteContext<"/api/catalogue/[id]">) => {
  await requireTeam(req);
  const id = featureIdParam((await params).id);
  const body = await parseJson(req, patchCatalogueBodySchema);
  if ("addRule" in body) return NextResponse.json({ feature: await addRule(id, body.addRule) });
  if ("addState" in body) return NextResponse.json({ feature: await addState(id, body.addState) });
  const { version, ...fields } = body;
  return NextResponse.json({ feature: await updateFeature(id, version, fields) });
});
