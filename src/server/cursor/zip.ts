import "server-only";
import { LIMITS } from "@shared/constants";
import { cardPlatform } from "@/lib/claude/files";
import { cardSpec } from "@/lib/claude/cards";
import type { ExportFilter } from "@/lib/exports/types";
import { snagId } from "@/lib/exports/format";
import { shotsById } from "../claude/data";
import { fallbackPng, imageCache, renderIssueCard } from "../claude/images";
import type { ZipEntry } from "../claude/zip-stream";
import type { Project } from "../db/schema";
import { loadExportData } from "../exports/data";
import { ApiError } from "../http";
import { placeOn } from "@/lib/issues/platforms";
import { tasksText } from "../send/sends";
import { getSendTemplate } from "../send/templates";

/**
 * Fix in Cursor → Download for several issues (SPEC §9.1): one ZIP with `tasks.md` (the Copy task text) and one card
 * image `SNAG-n.png` per issue. Duplicates are left out, as in every handoff. At most `LIMITS.cursorZipIssues` issues.
 */
export async function cursorZip(
  project: Project,
  filter: ExportFilter & { screen?: string },
  appUrl: string,
  hubIssueUrl: ((n: number) => string) | null,
): Promise<{ entries: AsyncGenerator<ZipEntry>; numbers: number[]; at: Date }> {
  const loaded = await loadExportData(project, filter, { appUrl });
  const data = { ...loaded, issues: loaded.issues.filter((i) => i.duplicateOf === null) };
  if (data.issues.length === 0) throw new ApiError("not_found", "No issues to fix: they are resolved, duplicates or gone.");
  if (data.issues.length > LIMITS.cursorZipIssues) {
    throw new ApiError("bad_request", `At most ${LIMITS.cursorZipIssues} issues per download. Select fewer, or use Copy task.`);
  }
  const template = await getSendTemplate("fix-in-cursor");
  const text = tasksText(template, data, hubIssueUrl);
  const screenByKey = new Map(data.screens.map((s) => [s.key, s]));
  const plan = data.issues.map((i) => ({ i, platform: cardPlatform(data, i) }));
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
    for (const { i, platform } of plan) {
      const screen = screenByKey.get(i.screenKey)!;
      const png = await renderIssueCard(cardSpec(i, screen, platform, (id) => older.get(id) ?? null), images).catch((err: unknown) => {
        console.error("card render failed", i.number, err);
        return fallbackPng(`${snagId(i.number)}: COULDN'T RENDER THE CARD`);
      });
      yield { name: `${snagId(i.number)}.png`, data: png, compress: false };
    }
  }
  return { entries: entries(), numbers: data.issues.map((i) => i.number), at: data.exportedAt };
}

/** `snag-cursor-<slug>-<yyyymmdd>.zip` (UTC). */
export function cursorZipName(slug: string, at: Date): string {
  return `snag-cursor-${slug}-${at.toISOString().slice(0, 10).replace(/-/g, "")}.zip`;
}
