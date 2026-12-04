import { NextResponse } from "next/server";
import { handle } from "@/server/http";
import { serveLocalFile, writeLocalUpload } from "@/server/storage/local-route";

type Ctx = RouteContext<"/api/storage/[...key]">;

/** Local driver only (dev and tests): public reads, like the R2 public bucket URL. 404 with R2. */
export const GET = handle(async (_req: Request, { params }: Ctx) => {
  const { key } = await params;
  return serveLocalFile(key.join("/"));
});

/** Local driver only: signed PUT, like an R2 presigned URL. */
export const PUT = handle(async (req: Request, { params }: Ctx) => {
  const { key } = await params;
  await writeLocalUpload(req, key.join("/"));
  return new NextResponse(null, { status: 200 });
});
