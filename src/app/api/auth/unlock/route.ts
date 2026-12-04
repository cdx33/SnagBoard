import { NextResponse } from "next/server";
import { z } from "zod";
import { beginUnlockAttempt, finishUnlockAttempt } from "@/server/auth/rate-limit";
import { assertSameOrigin, clientIp } from "@/server/auth/request";
import { isValidPasscode, setTeamCookie } from "@/server/auth/team";
import { ApiError, handle, parseJson } from "@/server/http";

const bodySchema = z.object({ passcode: z.string().min(1, "Enter the passcode.").max(200) });

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const { passcode } = await parseJson(req, bodySchema);
  const ip = clientIp(req);
  const attempt = await beginUnlockAttempt(ip);
  if (attempt.blocked) throw new ApiError("rate_limited", "Too many wrong passcodes. Try again in 10 minutes.");
  const ok = isValidPasscode(passcode);
  await finishUnlockAttempt(attempt.id, ok);
  if (!ok) throw new ApiError("unauthorized", "That passcode is not right.");
  await setTeamCookie();
  return NextResponse.json({ ok: true });
});
