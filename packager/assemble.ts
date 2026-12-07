/**
 * Rendered PNGs + annotations + scan data → manifest and package files. Shared by `build` (Figma) and
 * `sample` (synthetic images). No network.
 */
import pLimit from "p-limit";
import type { Annotations, Manifest } from "@shared/package-schema";
import type { DetectedCategory, ExcludedNode } from "./detect";
import { dHash, encodeScreen, makeThumb, toGray64, type GrayImage, type Scale } from "./images";
import type { ScanScreen } from "./scan-file";
import { EMPTY_TOKENS, type TokenNames } from "./tokens";
import { findDuplicates, findVariantPairs, VARIANT_THRESHOLD, type PairCandidate } from "./variants";

export interface Render {
  png: Buffer;
  scale: Scale;
}

export interface AssembleInput {
  packageId: string;
  createdAt: string;
  generator: string;
  source: Manifest["source"];
  device: Manifest["device"];
  categories: DetectedCategory[];
  /** All scanned screens; only `include: true` ones are packaged. */
  screens: ScanScreen[];
  excluded: ExcludedNode[];
  warnings: string[];
  renders: ReadonlyMap<string, Render>;
  annotations: ReadonlyMap<string, Annotations>;
  tokens?: TokenNames;
  threshold?: number;
  figmaLink: (nodeId: string) => string;
  onProgress?: (done: number, total: number) => void;
}

export interface AssembledPackage {
  manifest: Manifest;
  files: Map<string, Uint8Array | string>;
  /** Every candidate pair with its similarity (accepted or not), for the summary. */
  pairs: PairCandidate[];
}

export async function assemblePackage(input: AssembleInput): Promise<AssembledPackage> {
  const warnings = [...input.warnings];
  const excluded = [...input.excluded];
  const files = new Map<string, Uint8Array | string>();
  const gray = new Map<string, GrayImage>();

  const wanted = input.screens.filter((s) => s.include).sort((a, b) => a.order - b.order);
  for (const s of input.screens.filter((s) => !s.include)) {
    excluded.push({ figmaNodeId: s.figmaNodeId, figmaName: s.figmaName, reason: s.includeReason ?? "not included" });
  }

  const limit = pLimit(3);
  let done = 0;
  const processed = await Promise.all(
    wanted.map((s) =>
      limit(async () => {
        const render = input.renders.get(s.key);
        if (!render) return null;
        const [image, thumb, hash, g] = await Promise.all([
          encodeScreen(render.png),
          makeThumb(render.png),
          dHash(render.png, input.device.viewportHeight * render.scale),
          toGray64(render.png),
        ]);
        gray.set(s.key, g);
        input.onProgress?.(++done, wanted.length);
        return { screen: s, render, image, thumb, hash };
      }),
    ),
  );

  const screens: Manifest["screens"] = [];
  let scaleOne = 0;
  wanted.forEach((s, i) => {
    const p = processed[i];
    if (!p) {
      excluded.push({ figmaNodeId: s.figmaNodeId, figmaName: s.figmaName, reason: "image export failed" });
      warnings.push(`${s.displayName} (${s.figmaNodeId}) was left out: Figma did not export its image`);
      return;
    }
    if (p.render.scale === 1) scaleOne++;
    const imagePath = `screens/${s.key}.${p.image.ext}`;
    const thumbPath = `thumbs/${s.key}.webp`;
    const annotationsPath = `annotations/${s.key}.json`;
    files.set(imagePath, p.image.data);
    files.set(thumbPath, p.thumb.data);
    const ann =
      input.annotations.get(s.key) ??
      ({ screenKey: s.key, frame: { width: s.frame.width, height: s.frame.height }, texts: [], layers: [], components: [], colors: [], fonts: [] } satisfies Annotations);
    if (!input.annotations.has(s.key)) warnings.push(`${s.displayName}: no annotations (specs) available`);
    files.set(annotationsPath, JSON.stringify(ann));
    screens.push({
      key: s.key,
      figmaNodeId: s.figmaNodeId,
      figmaName: s.figmaName,
      displayName: s.displayName.trim(),
      stateLabel: s.stateLabel,
      categoryKey: s.categoryKey,
      order: screens.length + 1,
      frame: { ...s.frame },
      image: { path: imagePath, width: p.image.width, height: p.image.height, scale: p.render.scale },
      thumb: { path: thumbPath, width: p.thumb.width, height: p.thumb.height },
      hash: p.hash,
      annotationsPath,
      figmaLink: input.figmaLink(s.figmaNodeId),
    });
  });
  if (screens.length === 0) throw new Error("No screen images could be exported — nothing to package.");
  if (scaleOne > 0) warnings.push(`${scaleOne} screens rendered at scale 1 because they are taller than 8000 px or failed at scale 2`);

  const byKey = new Map(wanted.map((s) => [s.key, s]));
  const pairs = findVariantPairs(
    screens.map((s) => ({ ...s, kind: byKey.get(s.key)?.kind ?? "other" })),
    gray,
    input.device.width,
    input.threshold ?? VARIANT_THRESHOLD,
  );
  const variantGroups = pairs
    .filter((p) => p.accepted)
    .map((p, i) => ({
      key: `v${i + 1}`,
      phoneKey: p.phoneKey,
      fullKey: p.fullKey,
      similarity: p.similarity,
      reason: "same category, adjacent, top viewport similar",
    }));
  const duplicateGroups = findDuplicates(screens).map((keys, i) => ({
    key: `d${i + 1}`,
    screenKeys: keys,
    reason: "identical image hash and size",
  }));

  const used = new Set(screens.map((s) => s.categoryKey));
  const categories = input.categories
    .filter((c) => used.has(c.key))
    .sort((a, b) => a.order - b.order)
    .map((c, i) => ({ key: c.key, name: c.name.trim(), order: i + 1, source: c.source }));

  const manifest: Manifest = {
    format: "snagpkg",
    version: 1,
    packageId: input.packageId,
    createdAt: input.createdAt,
    generator: input.generator,
    source: input.source,
    device: input.device,
    categories,
    screens,
    variantGroups,
    duplicateGroups,
    excluded,
    warnings,
  };
  const tokenNames = collectTokenNames(screens.map((s) => input.annotations.get(s.key)), input.tokens ?? EMPTY_TOKENS);
  if (tokenNames) manifest.tokenNames = tokenNames;
  return { manifest, files, pairs };
}

/** Named colours/fonts seen in Figma styles, plus the optional token file. Undefined when there are none. */
function collectTokenNames(annotations: (Annotations | undefined)[], tokens: TokenNames): Manifest["tokenNames"] {
  const colors: Record<string, string> = { ...tokens.colors };
  const fonts = new Map(tokens.fonts.map((f) => [f.name, f]));
  for (const a of annotations) {
    for (const c of a?.colors ?? []) if (c.name && !colors[c.hex]) colors[c.hex] = c.name;
    for (const f of a?.fonts ?? [])
      if (f.name && !fonts.has(f.name)) fonts.set(f.name, { name: f.name, family: f.family, style: f.style, size: f.size });
  }
  if (Object.keys(colors).length === 0 && fonts.size === 0) return undefined;
  return { colors, fonts: [...fonts.values()] };
}
