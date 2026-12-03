import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { ApiError, handle } from "@/server/http";
import { lookupPackage } from "@/server/services/import";

/** `?packageId=` → the unfinished and/or finished project made from that package. */
export const GET = handle(async (req: Request) => {
  await requireTeam(req);
  const packageId = new URL(req.url).searchParams.get("packageId") ?? "";
  if (!/^pkg_[A-Za-z0-9]+$/.test(packageId)) throw new ApiError("bad_request", "packageId is missing or invalid.");
  return NextResponse.json(await lookupPackage(packageId));
});
