import type { Manifest } from "@shared/package-schema";

/** A small valid manifest (2 categories, 3 screens, one variant pair). Returns a fresh copy. */
export function validManifest(): Manifest {
  const screen = (key: string, order: number, categoryKey: string, height: number) => ({
    key,
    figmaNodeId: key.replace("-", ":"),
    figmaName: `Screen ${key}`,
    displayName: `Screen ${key}`,
    stateLabel: null,
    categoryKey,
    order,
    frame: { x: order * 500, y: 0, width: 430, height },
    image: { path: `screens/${key}.webp`, width: 860, height: height * 2, scale: 2 as const },
    thumb: { path: `thumbs/${key}.webp`, width: 240, height: 480 },
    hash: "c3a1f0e29b7d4410",
    annotationsPath: `annotations/${key}.json`,
    figmaLink: `https://www.figma.com/design/FILE/?node-id=${key}`,
  });
  return {
    format: "snagpkg",
    version: 1,
    packageId: "pkg_3f9c1a7e",
    createdAt: "2026-12-03T14:00:00Z",
    generator: "snag-packager@1.0.0",
    source: {
      figmaFileKey: "FILE",
      figmaFileName: "App",
      rootNodeId: "100:1",
      rootNodeName: "App Design v3",
      rootNodeType: "CANVAS",
      figmaUrl: "https://www.figma.com/design/FILE/?node-id=100-1",
    },
    device: { width: 430, viewportHeight: 932 },
    categories: [
      { key: "c1", name: "onboarding", order: 1, source: "heading" },
      { key: "c2", name: "pdp (product display page)", order: 2, source: "heading" },
    ],
    screens: [screen("101-1", 1, "c1", 932), screen("101-2", 2, "c2", 932), screen("101-3", 3, "c2", 4228)],
    variantGroups: [{ key: "v1", phoneKey: "101-2", fullKey: "101-3", similarity: 0.94, reason: "adjacent" }],
    duplicateGroups: [],
    excluded: [{ figmaNodeId: "101:4104", figmaName: "TYPE", reason: "label frame" }],
    warnings: [],
  };
}
