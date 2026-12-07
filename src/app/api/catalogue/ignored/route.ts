import { NextResponse } from "next/server";
import { ignoredNameBodySchema } from "@/lib/features/schemas";
import { getDisplayName } from "@/server/auth/name";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { ignoreName, listIgnored, unignoreName } from "@/server/services/catalogue";

/** Component names ignored by detection, team-wide (SPEC §8.3). Team. */
export const GET = handle(async (req: Request) => {
  await requireTeam(req);
  return NextResponse.json({ ignored: await listIgnored() });
});

export const POST = handle(async (req: Request) => {
  await requireTeam(req);
  const { name } = await parseJson(req, ignoredNameBodySchema);
  await ignoreName(name, await getDisplayName());
  return NextResponse.json({ ignored: await listIgnored() });
});

/** Un-ignore. */
export const DELETE = handle(async (req: Request) => {
  await requireTeam(req);
  const { name } = await parseJson(req, ignoredNameBodySchema);
  await unignoreName(name);
  return NextResponse.json({ ignored: await listIgnored() });
});
