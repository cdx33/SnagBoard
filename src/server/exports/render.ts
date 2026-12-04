import "server-only";
import { and, eq } from "drizzle-orm";
import { COMPARE_TILE_MAX_HEIGHT } from "@/lib/exports/compare";
import { getDb } from "../db";
import { buildShots, type Project } from "../db/schema";
import { ApiError } from "../http";
import { getIssueWithReplies } from "../services/issues";
import { listBuildShots, requireScreen } from "../services/steps";
import { compareHeights, fetchImage, renderCompareTile, renderCrop } from "./images";

/** `crop.png` and `compare.png` for one issue / one screen (SPEC §9). */

/**
 * The crop of one issue. Its ETag follows the issue's `version` (moves, edits and severity changes bump
 * it), so a revalidating browser gets a cheap 304 and never a stale crop; `render` runs sharp.
 */
export async function cropForIssue(project: Project, number: number): Promise<{ etag: string; render: () => Promise<Buffer> }> {
  const { issue } = await getIssueWithReplies(project, number);
  const etag = `"crop-${issue.id}-${issue.version}"`;
  const render = async () => {
    const screen = await requireScreen(project.id, issue.screenKey);
    let url = screen.imageUrl;
    let scale = screen.imageW / screen.frameW;
    if (issue.target === "build") {
      // The shot the issue was drawn on (also when it is an older one).
      const [shot] = issue.buildShotId
        ? await getDb().select().from(buildShots).where(and(eq(buildShots.id, issue.buildShotId), eq(buildShots.screenId, screen.id))).limit(1)
        : [];
      if (!shot) throw new ApiError("not_found", `The build shot for issue #${number} is no longer available.`);
      url = shot.url;
      // A build shot is shown at the design's width, so its scale is its width over the frame width.
      scale = shot.width / screen.frameW;
    }
    return renderCrop(await fetchImage(url), issue, issue.severity, scale);
  };
  return { etag, render };
}

export interface CompareTile {
  png: Buffer;
  tileCount: number;
}

/** Tile `tile` (1-based) of design vs current build shot; design only when there is no build shot. */
export async function compareForScreen(project: Project, screenKey: string, tile: number): Promise<CompareTile> {
  const screen = await requireScreen(project.id, screenKey);
  const [shot] = await listBuildShots(project, screenKey);
  const [design, build] = await Promise.all([fetchImage(screen.imageUrl), shot ? fetchImage(shot.url) : Promise.resolve(null)]);
  const heights = await compareHeights(design, build);
  const totalHeight = Math.max(heights.design, heights.build);
  const tileCount = Math.max(1, Math.ceil(totalHeight / COMPARE_TILE_MAX_HEIGHT));
  if (tile > tileCount) {
    throw new ApiError("not_found", `This screen has ${tileCount} ${tileCount === 1 ? "tile" : "tiles"}; tile ${tile} doesn't exist.`, { tileCount });
  }
  return { png: await renderCompareTile(design, build, tile, totalHeight), tileCount };
}
