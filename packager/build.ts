/** `package:build`: scan file → images + annotations → validated `.snagpkg.zip`. */
import { customAlphabet } from "nanoid";
import pLimit from "p-limit";
import type { Annotations } from "@shared/package-schema";
import { buildAnnotations } from "./annotations";
import { assemblePackage, type AssembledPackage, type Render } from "./assemble";
import { FigmaClient } from "./figma-client";
import { figmaNodeLink } from "./figma-url";
import { chooseScale, type Scale } from "./images";
import { freshnessProblem, type ScanFile, type ScanScreen } from "./scan-file";
import { EMPTY_TOKENS, type TokenNames } from "./tokens";
import { assertValidPackageZip, writePackageZip } from "./zip";

export const GENERATOR = "snag-packager@1.0.0";
const ANNOTATION_BATCH = 5;
const IMAGE_BATCH = 10;

export const newPackageId = (() => {
  const id = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 10);
  return () => `pkg_${id()}`;
})();

export interface BuildOptions {
  scan: ScanFile;
  token: string;
  scale: Scale;
  concurrency: number;
  force: boolean;
  tokens?: TokenNames;
  cacheRoot?: string;
  log: (message: string) => void;
}

export interface BuildResult extends AssembledPackage {
  zip: Buffer;
}

export class StaleScanError extends Error {}

export async function runBuild(opts: BuildOptions): Promise<BuildResult> {
  const { scan, log } = opts;
  const client = new FigmaClient({ token: opts.token, fileKey: scan.source.figmaFileKey, cacheRoot: opts.cacheRoot, log });
  log(`Figma token OK (${await client.me()}).`);

  const head = await client.nodes([scan.source.rootNodeId], 1);
  const problem = freshnessProblem(scan.source.lastModified, head.lastModified, opts.force);
  if (problem) throw new StaleScanError(problem);
  if (scan.source.lastModified !== head.lastModified) log(`Warning: the Figma file changed since the scan (--force).`);
  client.useVersion(head.version);

  const screens = scan.screens.filter((s) => s.include);
  const tokens = opts.tokens ?? EMPTY_TOKENS;

  log(`Reading specs for ${screens.length} screens…`);
  const annotations = await fetchAnnotations(client, screens, tokens, log);

  log(`Exporting ${screens.length} images…`);
  const { renders, warnings } = await exportImages(client, screens, opts.scale, opts.concurrency, log);

  log("Converting images and looking for phone/full pairs…");
  const pkg = await assemblePackage({
    packageId: newPackageId(),
    createdAt: new Date().toISOString(),
    generator: GENERATOR,
    source: {
      figmaFileKey: scan.source.figmaFileKey,
      figmaFileName: scan.source.figmaFileName,
      rootNodeId: scan.source.rootNodeId,
      rootNodeName: scan.source.rootNodeName,
      rootNodeType: scan.source.rootNodeType,
      figmaUrl: scan.source.figmaUrl,
    },
    device: scan.device,
    categories: scan.categories,
    screens: scan.screens,
    excluded: scan.excluded,
    warnings: [...scan.warnings, ...warnings],
    renders,
    annotations,
    tokens,
    figmaLink: (id) => figmaNodeLink(scan.source.figmaFileKey, id),
    onProgress: (done, total) => {
      if (done % 10 === 0 || done === total) log(`  converted ${done}/${total}`);
    },
  });

  const zip = await writePackageZip(pkg.manifest, pkg.files);
  await assertValidPackageZip(zip);
  return { ...pkg, zip };
}

async function fetchAnnotations(
  client: FigmaClient,
  screens: ScanScreen[],
  tokens: TokenNames,
  log: (m: string) => void,
): Promise<Map<string, Annotations>> {
  const out = new Map<string, Annotations>();
  const limit = pLimit(3);
  const batches: ScanScreen[][] = [];
  for (let i = 0; i < screens.length; i += ANNOTATION_BATCH) batches.push(screens.slice(i, i + ANNOTATION_BATCH));
  let done = 0;
  await Promise.all(
    batches.map((batch) =>
      limit(async () => {
        const res = await client.nodes(batch.map((s) => s.figmaNodeId));
        for (const s of batch) {
          const entry = res.nodes[s.figmaNodeId];
          if (entry) {
            const index = { components: entry.components, componentSets: entry.componentSets };
            out.set(s.key, buildAnnotations(entry.document, entry.styles ?? {}, tokens, index));
          }
        }
        done += batch.length;
        log(`  specs ${done}/${screens.length}`);
      }),
    ),
  );
  return out;
}

async function exportImages(
  client: FigmaClient,
  screens: ScanScreen[],
  requested: Scale,
  concurrency: number,
  log: (m: string) => void,
): Promise<{ renders: Map<string, Render>; warnings: string[] }> {
  const renders = new Map<string, Render>();
  const warnings: string[] = [];
  const downloads = pLimit(Math.max(1, concurrency));
  const batchesLimit = pLimit(2);

  const fetchOne = async (s: ScanScreen, scale: Scale, url?: string | null): Promise<boolean> => {
    try {
      const src = url === undefined ? (await client.imageUrls([s.figmaNodeId], scale))[s.figmaNodeId] : url;
      if (!src) return false;
      const png = await downloads(() => client.download(src, `image of ${s.displayName}`));
      await client.storePng(s.figmaNodeId, scale, png);
      renders.set(s.key, { png, scale });
      return true;
    } catch (err) {
      log(`  ${s.displayName}: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  };

  const fallback = async (s: ScanScreen, scale: Scale) => {
    if (await fetchOne(s, scale)) return;
    if (scale === 2 && (await fetchOne(s, 1))) return;
    warnings.push(`Figma could not export ${s.displayName} (${s.figmaNodeId})`);
  };

  // Group by scale; cached PNGs skip Figma entirely.
  const todo = new Map<Scale, ScanScreen[]>([[1, []], [2, []]]);
  for (const s of screens) {
    const scale = chooseScale(s.frame.height, requested);
    const cached = await client.cachedPng(s.figmaNodeId, scale);
    if (cached) renders.set(s.key, { png: cached, scale });
    else todo.get(scale)?.push(s);
  }
  if (renders.size > 0) log(`  ${renders.size} images reused from .packager-cache`);

  const total = screens.length;
  const jobs: Promise<void>[] = [];
  for (const [scale, list] of todo) {
    for (let i = 0; i < list.length; i += IMAGE_BATCH) {
      const batch = list.slice(i, i + IMAGE_BATCH);
      jobs.push(
        batchesLimit(async () => {
          let urls: Record<string, string | null> = {};
          try {
            urls = await client.imageUrls(batch.map((s) => s.figmaNodeId), scale);
          } catch (err) {
            log(`  image batch failed (${err instanceof Error ? err.message : String(err)}) — retrying one by one`);
          }
          await Promise.all(
            batch.map(async (s) => {
              const url = urls[s.figmaNodeId];
              if (!(url && (await fetchOne(s, scale, url)))) await fallback(s, scale);
            }),
          );
          log(`  images ${renders.size}/${total}`);
        }),
      );
    }
  }
  await Promise.all(jobs);
  return { renders, warnings };
}
