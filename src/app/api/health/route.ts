import { NextResponse } from "next/server";
import { getTeam } from "@/server/auth/team";
import { handle } from "@/server/http";
import { checkDb, checkStorage } from "@/server/services/health";

/** `{ ok }` for everyone; team also gets `{ db, storage }` (SPEC/B01). */
export const GET = handle(async () => {
  if (!(await getTeam())) return NextResponse.json({ ok: true });
  const [db, storage] = await Promise.all([checkDb(), checkStorage()]);
  return NextResponse.json({ ok: db && storage, db, storage }, { status: db && storage ? 200 : 503 });
});
