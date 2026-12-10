import "server-only";
import type { Platform } from "@shared/constants";
import { claudeBundle, type ClaudeBundle } from "@/lib/claude/bundle";
import { cardSpec, screenMarkers } from "@/lib/claude/cards";
import { BASELINE_OPTIONS, parseClaudeOptions, type ClaudeOptions } from "@/lib/claude/options";
import type { ClaudeDataset } from "@/lib/claude/types";
import { pickPlatform, placeOn, platformsOf } from "@/lib/issues/platforms";
import { ISSUE_STATUSES } from "@shared/constants";
import { ApiError } from "../http";
import { loadExportData } from "../exports/data";
import { parseExportFilter } from "../exports/query";
import { getIssueWithReplies } from "../services/issues";
import { listBuildShots } from "../services/steps";
import type { Project } from "../db/schema";
import { loadClaudeData, shotsById } from "./data";
import { fallbackPng, imageCache, renderIssueCard, renderScreenFiles, type ImageCache } from "./images";
import type { ZipEntry } from "./zip-stream";

/** Export for Claude (SPEC §9.2): request parsing, ZIP entries, issue cards. */

export function parseClaudeRequest(params: URLSearchParams): { filter: ReturnType<typeof parseExportFilter>; options: ClaudeOptions; baseline: boolean } {
  if (params.get("preset") === "baseline") {
    // Project baseline (SPEC §9.2): fixed scope and options, whatever else the URL says.
    const filter = parseExportFilter(new URLSearchParams({ status: "open" }));
    return { filter, options: BASELINE_OPTIONS, baseline: true };
  }
  const filter = parseExportFilter(params);
  try {
    return { filter, options: parseClaudeOptions(params), baseline: false };
  } catch (err) {
    throw new ApiError("bad_request", err instanceof Error ? err.message : "Invalid options.");
  }
}

/** The older shots build issues in the dataset sit on (for their cards). */
async function olderShots(c: ClaudeDataset, b: ClaudeBundle) {
  const screenByKey = new Map(c.data.screens.map((s) => [s.key, s]));
  const ids = new Set<string>();
  for (const card of b.cards.values()) {
    const i = c.data.issues.find((x) => x.number === card.issue);
    if (!i || i.target !== "build" || !card.file || !card.platform) continue;
    const current = screenByKey.get(i.screenKey)?.buildShots[card.platform] ?? null;
    const id = placeOn(i, card.platform, current?.id ?? null).buildShotId;
    if (id && id !== current?.id) ids.add(id);
  }
  return shotsById([...ids]);
}

/** Every ZIP entry in order: text, cards, screens. A card or screen that fails becomes a small "couldn't render" PNG. */
export async function* claudeZipEntries(c: ClaudeDataset, b: ClaudeBundle = claudeBundle(c), images: ImageCache = imageCache()): AsyncGenerator<ZipEntry> {
  for (const [name, data] of b.texts) yield { name, data, compress: true };
  const screenByKey = new Map(c.data.screens.map((s) => [s.key, s]));
  const issueByNumber = new Map(c.data.issues.map((i) => [i.number, i]));
  const older = await olderShots(c, b);
  const cardFiles = b.files.filter((f) => f.kind === "card");
  // Render the next card while the previous one is written (fetches are cached and limited to 4 at a time).
  const render = (n: number) => {
    const f = cardFiles[n]!;
    const i = issueByNumber.get(f.issue!)!;
    const screen = screenByKey.get(i.screenKey)!;
    const spec = cardSpec(i, screen, b.cards.get(i.number)?.platform ?? null, (id) => older.get(id) ?? null);
    return renderIssueCard(spec, images).catch((err) => {
      console.error("card render failed", i.number, err);
      return fallbackPng(`SNAG-${i.number}: COULDN'T RENDER THE CARD`);
    });
  };
  let next = cardFiles.length > 0 ? render(0) : null;
  for (let n = 0; n < cardFiles.length; n += 1) {
    const png = await next!;
    next = n + 1 < cardFiles.length ? render(n + 1) : null;
    yield { name: cardFiles[n]!.path, data: png, compress: false };
  }

  const screenFiles = b.files.filter((f) => f.kind === "screen");
  const groups = new Map<string, typeof screenFiles>();
  for (const f of screenFiles) groups.set(`${f.screen}|${f.platform}`, [...(groups.get(`${f.screen}|${f.platform}`) ?? []), f]);
  for (const files of groups.values()) {
    const first = files[0]!;
    const screen = screenByKey.get(first.screen!)!;
    const platform = first.platform as Platform;
    const shot = screen.buildShots[platform];
    let pngs: Buffer[];
    try {
      pngs = await renderScreenFiles({ designUrl: screen.imageUrl, shotUrl: shot?.url ?? null, markers: screenMarkers(c.data.issues, screen, platform) }, images);
    } catch (err) {
      console.error("screen render failed", screen.key, err);
      pngs = [];
    }
    for (const [k, f] of files.entries()) {
      yield { name: f.path, data: pngs[k] ?? (await fallbackPng(`${screen.key}: COULDN'T RENDER THIS SCREEN`)), compress: false };
    }
    images.forget(screen.imageUrl);
    if (shot) images.forget(shot.url);
  }
}

/**
 * The card of one issue (`card.png`), any status. ETag = issue version + platform + the shot drawn on, so a revalidating
 * client gets a cheap 304 and never a stale card.
 */
export async function cardForIssue(project: Project, number: number, wanted: Platform | null, appUrl: string): Promise<{ etag: string; render: () => Promise<Buffer> }> {
  const { issue } = await getIssueWithReplies(project, number);
  const platform = pickPlatform(platformsOf(issue), wanted);
  const [current] = await listBuildShots(project, issue.screenKey, platform);
  const place = placeOn(issue, platform, current?.id ?? null);
  const o = current?.overlay;
  const etag = `"card-${issue.id}-${issue.version}-${platform}-${current?.id ?? "n"}-${place.buildShotId ?? "d"}-${o ? `${o.dx}_${o.dy}_${o.scale}` : "0"}"`;
  const render = async () => {
    const data = await loadExportData(
      project,
      { status: [...ISSUE_STATUSES], severity: null, type: null, category: null, round: null, source: null, hasJira: null, platform: null, assignee: null, feature: null, numbers: [number] },
      { appUrl, specs: true },
    );
    const i = data.issues[0];
    const screen = i ? data.screens.find((s) => s.key === i.screenKey) : undefined;
    if (!i || !screen) throw new ApiError("not_found", `Issue #${number} doesn't exist.`);
    const older = place.buildShotId && place.buildShotId !== current?.id ? await shotsById([place.buildShotId]) : new Map();
    return renderIssueCard(cardSpec(i, screen, platform, (id) => older.get(id) ?? null), imageCache());
  };
  return { etag, render };
}

export { loadClaudeData };
