import { NextResponse } from "next/server";
import { getTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { checkBlob, checkDb } from "@/server/services/health";

/** `{ ok }` for everyone; team also gets `{ db, blob }` (SPEC/B01). */
export const GET = handle(async () => {
  if (!(await getTeam())) return NextResponse.json({ ok: true });
  const [db, blob] = await Promise.all([checkDb(), checkBlob()]);
  return NextResponse.json({ ok: db && blob, db, blob }, { status: db && blob ? 200 : 503 });
});
