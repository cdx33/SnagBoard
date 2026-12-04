import { z } from "zod";
import { ApiError, handle } from "@/server/http";
import { imageResponse } from "@/server/exports/response";
import { parsePlatform } from "@/lib/issues/platforms";
import { compareForScreen } from "@/server/exports/render";
import { screenKeyParam, slugParam } from "@/server/route-params";
import { requireViewableProject } from "@/server/services/steps";

const tileSchema = z.coerce.number().int().min(1).max(1000);

/** Design and current build shot side by side (600 px each), sliced into tiles of at most 1600 px. Header `X-Tile-Count`. */
export const GET = handle(async (req: Request, { params }: RouteContext<"/api/p/[slug]/s/[key]/compare.png">) => {
  const { slug, key } = await params;
  const project = await requireViewableProject(slugParam(slug));
  const tile = tileSchema.safeParse(new URL(req.url).searchParams.get("tile") || "1");
  if (!tile.success) throw new ApiError("bad_request", "tile: use a whole number from 1.");
  const { png, tileCount } = await compareForScreen(project, screenKeyParam(key), tile.data, parsePlatform(new URL(req.url).searchParams.get("platform")));
  return imageResponse(png, { "x-tile-count": String(tileCount), "access-control-expose-headers": "X-Tile-Count" });
});
