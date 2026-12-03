import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { listInbox } from "@/server/services/inbox";

/** Packages waiting to import (team only). */
export const GET = handle(async (req: Request) => {
  await requireTeam(req);
  return NextResponse.json({ packages: await listInbox() });
});
