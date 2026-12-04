import "server-only";
import { and, eq } from "drizzle-orm";
import type { Platform } from "@shared/constants";
import { COMPARE_TILE_MAX_HEIGHT } from "@/lib/exports/compare";
import { pickPlatform, placeOn, platformsOf } from "@/lib/issues/platforms";
import { getDb } from "../db";
import { buildShots, type Project } from "../db/schema";
import { ApiError } from "../http";
import { getIssueWithReplies } from "../services/issues";
import { listBuildShots, orderedPlatforms, requireScreen } from "../services/steps";
import { compareHeights, fetchImage, renderCompareTile, renderCrop } from "./images";

/** `crop.png` and `compare.png` for one issue / one screen (SPEC §9). */

/**
 * The crop of one issue on one platform (`platform`: the wanted one if the issue is on it, else its first). Its
 * ETag follows the issue's `version` (moves, edits and severity changes bump it) and, for build issues on a
 * platform without an own place, that platform's current shot; so a revalidating browser gets a cheap 304 and
 * never a stale crop; `render` runs sharp.
 */
export async function cropForIssue(
  project: Project,
  number: number,
  wanted: Platform | null,
): Promise<{ etag: string; render: () => Promise<Buffer> }> {
  const { issue } = await getIssueWithReplies(project, number);
  const platform = pickPlatform(platformsOf(issue), wanted);
  const current = issue.target === "build" ? ((await listBuildShots(project, issue.screenKey, platform))[0] ?? null) : null;
  const place = placeOn(issue, platform, current?.id ?? null);
  const etag = `"crop-${issue.id}-${issue.version}-${platform}-${place.buildShotId ?? "d"}"`;
  const render = async () => {
    const screen = await requireScreen(project.id, issue.screenKey);
    let url = screen.imageUrl;
    let scale = screen.imageW / screen.frameW;
    if (issue.target === "build") {
      // The shot the issue is drawn on for this platform (also when it is an older one).
      const [shot] = place.buildShotId
        ? await getDb().select().from(buildShots).where(and(eq(buildShots.id, place.buildShotId), eq(buildShots.screenId, screen.id))).limit(1)
        : [];
      if (!shot) throw new ApiError("not_found", `The build shot for issue #${number} is no longer available.`);
      url = shot.url;
      // A build shot is shown at the design's width, so its scale is its width over the frame width.
      scale = shot.width / screen.frameW;
    }
    return renderCrop(await fetchImage(url), { ...issue, ...place.geometry }, issue.severity, scale);
  };
  return { etag, render };
}

export interface CompareTile {
  png: Buffer;
  tileCount: number;
}

/** Tile `tile` (1-based) of design vs a platform's current build shot; design only when there is no build shot. */
export async function compareForScreen(project: Project, screenKey: string, tile: number, wanted: Platform | null): Promise<CompareTile> {
  const screen = await requireScreen(project.id, screenKey);
  const platform = pickPlatform(orderedPlatforms(project.platforms), wanted);
  const [shot] = await listBuildShots(project, screenKey, platform);
  const [design, build] = await Promise.all([fetchImage(screen.imageUrl), shot ? fetchImage(shot.url) : Promise.resolve(null)]);
  const heights = await compareHeights(design, build);
  const totalHeight = Math.max(heights.design, heights.build);
  const tileCount = Math.max(1, Math.ceil(totalHeight / COMPARE_TILE_MAX_HEIGHT));
  if (tile > tileCount) {
    throw new ApiError("not_found", `This screen has ${tileCount} ${tileCount === 1 ? "tile" : "tiles"}; tile ${tile} doesn't exist.`, { tileCount });
  }
  return { png: await renderCompareTile(design, build, tile, totalHeight), tileCount };
}
