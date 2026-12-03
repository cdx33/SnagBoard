/** `package:scan`: Figma link → scan file (screens, categories, exclusions). */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { detectScreens, type DetectOptions } from "./detect";
import { FigmaClient } from "./figma-client";
import type { FigmaNode } from "./figma-types";
import { figmaNodeLink, parseFigmaUrl } from "./figma-url";
import { SCAN_FORMAT, scanFileSchema, type ScanFile } from "./scan-file";

export interface ScanOptions {
  url: string;
  token: string;
  includeArchive: boolean;
  exclude: string[];
  labelFrame: string;
  deviceWidth: number | null;
  cacheRoot?: string;
  saveFixture?: string;
  log: (message: string) => void;
}

export class UsageError extends Error {}

export function toRegex(pattern: string): RegExp {
  try {
    return new RegExp(pattern, "i");
  } catch {
    throw new UsageError(`--exclude "${pattern}" is not a valid regular expression`);
  }
}

/** Fixture form of a tree: only what detection needs (no fills, effects, images). */
export function trimTree(node: FigmaNode): FigmaNode {
  const out: FigmaNode = { id: node.id, name: node.name, type: node.type };
  if (node.visible === false) out.visible = false;
  if (node.absoluteBoundingBox) out.absoluteBoundingBox = node.absoluteBoundingBox;
  if (node.type === "TEXT") {
    if (node.characters !== undefined) out.characters = node.characters;
    if (node.style) out.style = { fontFamily: node.style.fontFamily, fontSize: node.style.fontSize };
  }
  if (node.children) out.children = node.children.map(trimTree);
  return out;
}

export async function runScan(opts: ScanOptions): Promise<ScanFile> {
  const link = parseFigmaUrl(opts.url);
  const client = new FigmaClient({ token: opts.token, fileKey: link.fileKey, log: opts.log });
  const handle = await client.me();
  opts.log(`Figma token OK (${handle}).`);

  if (!link.nodeId) {
    const pages = await client.pages();
    throw new UsageError(
      [
        "Add a page or section link (right-click the page → Copy link).",
        "Pages in this file:",
        ...pages.map((p) => `  - ${p.name}: ${figmaNodeLink(link.fileKey, p.id)}`),
      ].join("\n"),
    );
  }

  const res = await client.nodes([link.nodeId], 2);
  const root = res.nodes[link.nodeId]?.document as FigmaNode;
  opts.log(`Scanning "${root.name}" (${root.type}) in "${res.name}"…`);

  // Load section children one level deeper so label frames inside sections can be read.
  if (root.type === "CANVAS" || root.type === "SECTION") {
    const sections = (root.children ?? []).filter(
      (c) => c.type === "SECTION" && c.visible !== false && (opts.includeArchive || !/archive/i.test(c.name)),
    );
    if (sections.length > 0) {
      const deep = await client.nodes(sections.map((s) => s.id), 2);
      for (const s of sections) {
        const loaded = deep.nodes[s.id]?.document;
        if (loaded?.children) s.children = loaded.children;
      }
    }
  }

  if (opts.saveFixture) {
    await mkdir(dirname(opts.saveFixture), { recursive: true });
    const fixture = { fileKey: link.fileKey, fileName: res.name, lastModified: res.lastModified, rootNodeId: link.nodeId, root: trimTree(root) };
    await writeFile(opts.saveFixture, `${JSON.stringify(fixture)}\n`);
    opts.log(`Saved trimmed tree to ${opts.saveFixture}`);
  }

  const detectOptions: DetectOptions = {
    includeArchive: opts.includeArchive,
    exclude: opts.exclude.map(toRegex),
    labelFrame: opts.labelFrame,
    deviceWidth: opts.deviceWidth ?? undefined,
  };
  const result = detectScreens(root, detectOptions);

  const rootNodeType = root.type === "CANVAS" || root.type === "SECTION" ? root.type : "FRAME";
  return scanFileSchema.parse({
    format: SCAN_FORMAT,
    version: 1,
    createdAt: new Date().toISOString(),
    source: {
      figmaFileKey: link.fileKey,
      figmaFileName: res.name,
      rootNodeId: link.nodeId,
      rootNodeName: root.name,
      rootNodeType,
      figmaUrl: figmaNodeLink(link.fileKey, link.nodeId),
      lastModified: res.lastModified,
      version: res.version,
    },
    options: { includeArchive: opts.includeArchive, exclude: opts.exclude, labelFrame: opts.labelFrame, deviceWidth: opts.deviceWidth },
    ...result,
  } satisfies ScanFile);
}
