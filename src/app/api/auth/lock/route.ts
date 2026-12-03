import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/server/auth/request";
import { clearTeamCookie } from "@/server/auth/team";
import { handle } from "@/server/http";

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  await clearTeamCookie();
  return NextResponse.json({ ok: true });
});
