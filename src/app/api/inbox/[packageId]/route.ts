import { NextResponse } from "next/server";
import { requireTeam } from "@/server/auth/team";
import { ApiError, handle } from "@/server/http";
import { deleteInboxPackage } from "@/server/services/inbox";

export const DELETE = handle(async (req: Request, { params }: RouteContext<"/api/inbox/[packageId]">) => {
  await requireTeam(req);
  const { packageId } = await params;
  if (!/^pkg_[A-Za-z0-9]+$/.test(packageId)) throw new ApiError("bad_request", "Unknown package id.");
  const deleted = await deleteInboxPackage(packageId);
  if (deleted === 0) throw new ApiError("not_found", "That package is no longer in the inbox.");
  return NextResponse.json({ ok: true });
});
