import "server-only";
import { LIMITS, type Platform } from "@shared/constants";
import { cardSpec } from "@/lib/claude/cards";
import { taskPlatforms } from "@/lib/exports/tasks";
import type { ExportFilter } from "@/lib/exports/types";
import { snagId } from "@/lib/exports/format";
import { placeOn } from "@/lib/issues/platforms";
import type { VennOptions } from "@/lib/send/venn-options";
import { shotsById } from "../claude/data";
import { fallbackPng, imageCache, renderIssueCard } from "../claude/images";
import type { ZipEntry } from "../claude/zip-stream";
import type { Project } from "../db/schema";
import { loadExportData } from "../exports/data";
import { ApiError } from "../http";
import { tasksText } from "../send/sends";
import { getSendTemplate } from "../send/templates";

/**
 * Fix with Venn proposal → Download for several issues (SPEC §9.1, B19): one ZIP with `tasks.md` (the Copy task text)
 * and the issue cards for each task's platforms — `SNAG-n.png` for one platform, `SNAG-n-ios.png` + `SNAG-n-android.png`
 * when the task covers both. Duplicates are left out, as in every handoff. At most `LIMITS.vennZipIssues` issues.
 */
export async function vennZip(
  project: Project,
  filter: ExportFilter & { screen?: string },
  appUrl: string,
  venn: VennOptions,
): Promise<{ entries: AsyncGenerator<ZipEntry>; numbers: number[]; at: Date }> {
  const loaded = await loadExportData(project, filter, { appUrl });
  const data = { ...loaded, issues: loaded.issues.filter((i) => i.duplicateOf === null) };
  if (data.issues.length === 0) throw new ApiError("not_found", "No issues to fix: they are resolved, duplicates or gone.");
  if (data.issues.length > LIMITS.vennZipIssues) {
    throw new ApiError("bad_request", `At most ${LIMITS.vennZipIssues} issues per download. Select fewer, or use Copy task.`);
  }
  const text = tasksText(await getSendTemplate("fix-with-venn-proposal"), data, venn);
  const screenByKey = new Map(data.screens.map((s) => [s.key, s]));
  const plan = data.issues.flatMap((i) => {
    const plats = taskPlatforms(data, i, venn.platform).filter((p) => i.platforms.some((x) => x.platform === p));
    const list: (Platform | null)[] = plats.length ? plats : [null];
    return list.map((platform) => ({ i, platform, name: list.length > 1 && platform ? `${snagId(i.number)}-${platform}.png` : `${snagId(i.number)}.png` }));
  });
  const olderIds = new Set<string>();
  for (const { i, platform } of plan) {
    if (i.target !== "build" || !platform) continue;
    const current = screenByKey.get(i.screenKey)?.buildShots[platform] ?? null;
    const id = placeOn(i, platform, current?.id ?? null).buildShotId;
    if (id && id !== current?.id) olderIds.add(id);
  }
  const older = await shotsById([...olderIds]);
  const images = imageCache();

  async function* entries(): AsyncGenerator<ZipEntry> {
    yield { name: "tasks.md", data: Buffer.from(text, "utf8"), compress: true };
    for (const { i, platform, name } of plan) {
      const screen = screenByKey.get(i.screenKey)!;
      const png = await renderIssueCard(cardSpec(i, screen, platform, (id) => older.get(id) ?? null), images).catch((err: unknown) => {
        console.error("card render failed", i.number, err);
        return fallbackPng(`${snagId(i.number)}: COULDN'T RENDER THE CARD`);
      });
      yield { name, data: png, compress: false };
    }
  }
  return { entries: entries(), numbers: data.issues.map((i) => i.number), at: data.exportedAt };
}

/** `snag-venn-<slug>-<yyyymmdd>.zip` (UTC). */
export function vennZipName(slug: string, at: Date): string {
  return `snag-venn-${slug}-${at.toISOString().slice(0, 10).replace(/-/g, "")}.zip`;
}
