/**
 * `package:sample`: a tiny synthetic package for tests — no Figma needed.
 * 3 categories, 6 screens, one phone/full pair (PDP) and one identical duplicate (CART).
 * Deterministic: same code → same bytes.
 */
import sharp from "sharp";
import type { Annotations } from "@shared/package-schema";
import { buildAnnotations } from "./annotations";
import { assemblePackage, type AssembledPackage, type Render } from "./assemble";
import type { DetectedCategory } from "./detect";
import type { FigmaNode } from "./figma-types";
import { figmaNodeLink } from "./figma-url";
import type { ScanScreen } from "./scan-file";
import { assertValidPackageZip, writePackageZip } from "./zip";

const W = 430;
const H = 932;
const FILE_KEY = "SAMPLEfile0001";

interface Block {
  y: number;
  h: number;
  color: string;
  label?: string;
}

interface SampleScreen {
  id: string;
  name: string;
  label: string | null;
  category: string;
  x: number;
  y: number;
  height: number;
  background: string;
  blocks: Block[];
}

const header = (color: string): Block => ({ y: 0, h: 96, color, label: "Header" });
const tabBar: Block = { y: H - 84, h: 84, color: "#2B2B2B", label: "Tab bar" };
const pdpBlocks: Block[] = [
  header("#542338"),
  { y: 120, h: 420, color: "#C5587A", label: "Product image" },
  { y: 560, h: 40, color: "#542338", label: "Product title" },
  { y: 616, h: 24, color: "#8A6D5B", label: "Price" },
  { y: 660, h: 56, color: "#1F1F1F", label: "Add to bag" },
];

const SCREENS: SampleScreen[] = [
  { id: "101:1", name: "SPLASH SCREEN", label: null, category: "c1", x: 0, y: 0, height: H, background: "#F8F4F2", blocks: [{ y: 380, h: 120, color: "#542338", label: "Logo" }] },
  { id: "101:2", name: "WELCOME", label: null, category: "c1", x: 500, y: 0, height: H, background: "#FFFFFF", blocks: [header("#C5587A"), { y: 700, h: 56, color: "#1F1F1F", label: "Get started" }, tabBar] },
  { id: "101:3", name: "PDP - DEFAULT", label: "Default", category: "c2", x: 2000, y: 0, height: H, background: "#F8F4F2", blocks: [...pdpBlocks, tabBar] },
  {
    id: "101:4",
    name: "PDP - DEFAULT",
    label: "Default",
    category: "c2",
    x: 2500,
    y: 0,
    height: 2000,
    background: "#F8F4F2",
    blocks: [...pdpBlocks, { y: 760, h: 600, color: "#E9DCD5", label: "Details" }, { y: 1400, h: 500, color: "#D8C3B8", label: "Reviews" }],
  },
  { id: "101:5", name: "CART", label: null, category: "c3", x: 4000, y: 0, height: H, background: "#FFFFFF", blocks: [header("#542338"), { y: 140, h: 160, color: "#E9DCD5", label: "Line item" }, { y: 760, h: 56, color: "#1F1F1F", label: "Checkout" }] },
  { id: "101:6", name: "CART", label: null, category: "c3", x: 4500, y: 0, height: H, background: "#FFFFFF", blocks: [header("#542338"), { y: 140, h: 160, color: "#E9DCD5", label: "Line item" }, { y: 760, h: 56, color: "#1F1F1F", label: "Checkout" }] },
];

const CATEGORIES: DetectedCategory[] = [
  { key: "c1", name: "onboarding", order: 1, source: "heading" },
  { key: "c2", name: "pdp (product display page)", order: 2, source: "heading" },
  { key: "c3", name: "cart & wishlist", order: 3, source: "heading" },
];

const hexToFigma = (hex: string) => ({
  r: parseInt(hex.slice(1, 3), 16) / 255,
  g: parseInt(hex.slice(3, 5), 16) / 255,
  b: parseInt(hex.slice(5, 7), 16) / 255,
  a: 1,
});

async function render(s: SampleScreen, scale: 1 | 2): Promise<Buffer> {
  const rects = s.blocks
    .map((b) => `<rect x="${24 * scale}" y="${b.y * scale}" width="${(W - 48) * scale}" height="${b.h * scale}" rx="${8 * scale}" fill="${b.color}"/>`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${s.height * scale}"><rect width="100%" height="100%" fill="${s.background}"/>${rects}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** A small Figma-like tree so the sample's annotations come from the real annotation code. */
function tree(s: SampleScreen): FigmaNode {
  return {
    id: s.id,
    name: s.name,
    type: "FRAME",
    absoluteBoundingBox: { x: s.x, y: s.y, width: W, height: s.height },
    fills: [{ type: "SOLID", color: hexToFigma(s.background) }],
    children: s.blocks.map((b, i) => ({
      id: `I${s.id};9:${i + 1}`,
      name: b.label ?? `Block ${i + 1}`,
      type: "FRAME",
      absoluteBoundingBox: { x: s.x + 24, y: s.y + b.y, width: W - 48, height: b.h },
      fills: [{ type: "SOLID", color: hexToFigma(b.color) }],
      children: [
        {
          id: `I${s.id};9:${i + 1};1:1`,
          name: b.label ?? "Text",
          type: "TEXT",
          characters: (b.label ?? "Text").toUpperCase(),
          absoluteBoundingBox: { x: s.x + 40, y: s.y + b.y + 8, width: 200, height: 16 },
          style: { fontFamily: "Gotham", fontPostScriptName: "Gotham-Medium", fontWeight: 500, fontSize: 14, lineHeightPx: 16, letterSpacing: 1, textCase: "UPPER" },
          fills: [{ type: "SOLID", color: hexToFigma("#FFFFFF") }],
          styles: { text: "S:font-bold" },
        },
      ],
    })),
  };
}

export async function buildSample(): Promise<AssembledPackage & { zip: Buffer }> {
  const screens: ScanScreen[] = SCREENS.map((s, i) => ({
    key: s.id.replace(":", "-"),
    figmaNodeId: s.id,
    figmaName: s.name,
    displayName: s.name,
    stateLabel: s.label,
    categoryKey: s.category,
    order: i + 1,
    include: true,
    includeReason: null,
    kind: s.height === H ? "phone" : "full",
    frame: { x: s.x, y: s.y, width: W, height: s.height },
  }));
  // Same rule as detection: duplicate names get " (2)".
  screens[3].displayName = "PDP - DEFAULT (2)";
  screens[5].displayName = "CART (2)";

  const renders = new Map<string, Render>();
  const annotations = new Map<string, Annotations>();
  for (const s of SCREENS) {
    const key = s.id.replace(":", "-");
    renders.set(key, { png: await render(s, 2), scale: 2 });
    annotations.set(key, buildAnnotations(tree(s), { "S:font-bold": { name: "Font Group/Fonts/Bold" } }));
  }

  const pkg = await assemblePackage({
    packageId: "pkg_sample0001",
    createdAt: "2026-12-03T12:00:00Z",
    generator: "snag-packager@1.0.0 (sample)",
    source: {
      figmaFileKey: FILE_KEY,
      figmaFileName: "Sample app",
      rootNodeId: "100:1",
      rootNodeName: "App Design",
      rootNodeType: "CANVAS",
      figmaUrl: figmaNodeLink(FILE_KEY, "100:1"),
    },
    device: { width: W, viewportHeight: H },
    categories: CATEGORIES,
    screens,
    excluded: [{ figmaNodeId: "101:99", figmaName: "TYPE", reason: "label frame" }],
    warnings: [],
    renders,
    annotations,
    figmaLink: (id) => figmaNodeLink(FILE_KEY, id),
  });
  const zip = await writePackageZip(pkg.manifest, pkg.files);
  await assertValidPackageZip(zip);
  return { ...pkg, zip };
}
