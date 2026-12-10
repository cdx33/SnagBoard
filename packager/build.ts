/** `package:build`: scan file → images + annotations → validated `.snagpkg.zip`. */
import { customAlphabet } from "nanoid";
import pLimit from "p-limit";
import type { Annotations } from "@shared/package-schema";
import { buildAnnotations } from "./annotations";
import { TREE_WARN_BYTES, treeBytes } from "./tree";
import { canvasContext, findNotes, matchComments, mergeContext, placeOf, screenContext, type ScreenContextResult } from "./context";
import { assemblePackage, type AssembledPackage, type Render } from "./assemble";
import { FigmaClient, FigmaError } from "./figma-client";
import type { FigmaComment, FigmaNode } from "./figma-types";
import { figmaNodeLink } from "./figma-url";
import { chooseScale, type Scale } from "./images";
import { loadRootTree } from "./root-tree";
import { freshnessProblem, type ScanFile, type ScanScreen } from "./scan-file";
import { EMPTY_TOKENS, type TokenNames } from "./tokens";
import { assertValidPackageZip, writePackageZip } from "./zip";

export const GENERATOR = "snag-packager@1.0.0";
const ANNOTATION_BATCH = 5;
const IMAGE_BATCH = 10;
const NOTE_BATCH = 20;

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
  /** Also collect Figma comments pinned inside each screen (needs scope `file_comments:read`). */
  comments?: boolean;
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
  const { annotations, contexts } = await fetchAnnotations(client, screens, tokens, log);

  log("Collecting design notes (labels, notes, annotations, descriptions)…");
  const contextWarnings = await addDesignContext(client, scan, screens, annotations, contexts, !!opts.comments, log);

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
    warnings: [...scan.warnings, ...contextWarnings, ...treeWarnings(screens, annotations), ...warnings],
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

/** PACKAGE-FORMAT §1 `tree`: warn when a screen's element tree is larger than 2 MB of JSON (B16). */
export function treeWarnings(screens: readonly { key: string; displayName: string }[], annotations: Map<string, Annotations>): string[] {
  const out: string[] = [];
  for (const s of screens) {
    const tree = annotations.get(s.key)?.tree;
    if (!tree) continue;
    const bytes = treeBytes(tree);
    if (bytes > TREE_WARN_BYTES) out.push(`Screen ${s.displayName}: element tree is ${(bytes / 1024 / 1024).toFixed(1)} MB`);
  }
  return out;
}

async function fetchAnnotations(
  client: FigmaClient,
  screens: ScanScreen[],
  tokens: TokenNames,
  log: (m: string) => void,
): Promise<{ annotations: Map<string, Annotations>; contexts: Map<string, ScreenContextResult> }> {
  const out = new Map<string, Annotations>();
  const contexts = new Map<string, ScreenContextResult>();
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
            contexts.set(s.key, screenContext(entry.document, index));
          }
        }
        done += batch.length;
        log(`  specs ${done}/${screens.length}`);
      }),
    ),
  );
  return { annotations: out, contexts };
}

/**
 * Design notes (docs/PACKAGER.md "Design context"): labels and notes from the root tree, annotations and component
 * descriptions from the screens' trees, comments with `--comments`. Sets `annotations.designContext`. Returns warnings.
 */
async function addDesignContext(
  client: FigmaClient,
  scan: ScanFile,
  screens: ScanScreen[],
  annotations: Map<string, Annotations>,
  contexts: Map<string, ScreenContextResult>,
  withComments: boolean,
  log: (m: string) => void,
): Promise<string[]> {
  const warnings: string[] = [];
  const { root } = await loadRootTree(client, scan.source.rootNodeId, scan.options.includeArchive);
  const notes = findNotes(root);
  const deepNotes = new Map<string, FigmaNode>();
  for (let i = 0; i < notes.length; i += NOTE_BATCH) {
    const ids = notes.slice(i, i + NOTE_BATCH).map((n) => n.id);
    try {
      const res = await client.nodes(ids);
      for (const id of ids) {
        const doc = res.nodes[id]?.document;
        if (doc) deepNotes.set(id, doc);
      }
    } catch (err) {
      log(`  notes: ${err instanceof Error ? err.message : String(err)} — using the shallow tree`);
    }
  }
  const canvas = canvasContext(root, scan.screens, scan.categories, deepNotes);

  let comments = new Map<string, NonNullable<Annotations["designContext"]>["items"]>();
  if (withComments) {
    try {
      const all: FigmaComment[] = await client.comments();
      comments = matchComments(
        all,
        screens.map((s) => ({ key: s.key, figmaNodeId: s.figmaNodeId, frame: s.frame, ids: contexts.get(s.key)?.ids ?? new Set<string>() })),
      );
      log(`  ${all.length} comments read, ${[...comments.values()].reduce((n, l) => n + l.length, 0)} pinned inside screens`);
    } catch (err) {
      const why = err instanceof FigmaError && err.status === 403 ? "the token needs the scope File comments: Read (file_comments:read)" : err instanceof Error ? err.message : String(err);
      const message = `Comments skipped: ${why}`;
      log(`  ${message}`);
      warnings.push(message);
    }
  }

  const categories = new Map(scan.categories.map((c) => [c.key, c]));
  let withNotes = 0;
  for (const s of screens) {
    const a = annotations.get(s.key);
    if (!a) continue;
    const { section, heading } = placeOf(categories.get(s.categoryKey));
    const ctx = mergeContext(section, heading, [
      ...(canvas.get(s.key) ?? []),
      ...(contexts.get(s.key)?.items ?? []),
      ...(comments.get(s.key) ?? []),
    ]);
    a.designContext = ctx;
    if (ctx.items.length) withNotes++;
  }
  log(`  design notes on ${withNotes}/${screens.length} screens`);
  return warnings;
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
