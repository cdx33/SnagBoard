import { NextResponse } from "next/server";
import { inboxInfoSchema } from "@shared/inbox-schema";
import { requireTeam } from "@/server/auth/team";
import { handle, parseJson } from "@/server/http";
import { addInboxPackage, listInbox } from "@/server/services/inbox";

/** Packages waiting to import (team only). */
export const GET = handle(async (req: Request) => {
  await requireTeam(req);
  return NextResponse.json({ packages: await listInbox() });
});

/** Registers a package the packager uploaded to storage (team: passcode header or cookie). */
export const POST = handle(async (req: Request) => {
  await requireTeam(req);
  const info = await addInboxPackage(await parseJson(req, inboxInfoSchema));
  return NextResponse.json({ package: info }, { status: 201 });
});
