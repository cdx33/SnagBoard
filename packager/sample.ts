/**
 * `package:sample`: a tiny synthetic package for tests — no Figma needed.
 * 3 categories, 6 screens, one phone/full pair (PDP) and one identical duplicate (CART).
 * Some blocks are component instances (B11 feature detection): image-VGallery, Sticky CTA, SuperListCell-GWP
 * (variant Type=Reached), PDP REVIEWS, and an unmapped "Start Button" on WELCOME.
 * Design notes (B15): a label above CART, a Note next to PDP - DEFAULT (mentions "Sale price", which no layer name
 * does), a Dev Mode annotation on WELCOME's button and a description on the GWP component set (used on both CARTs, so
 * the app shows it once as a shared component note). A category note sits under the "cart & wishlist" heading, above
 * its first row.
 * Element tree (B16): the long PDP's Details block holds a "Size card" (auto layout, shadow) with a text, an "Add button"
 * instance (Button, Type=Secondary; auto layout) that contains an `ic_heart` icon instance (a vector inside) and a
 * label, and a "Swatch image" with an image fill.
 * Deterministic: same code → same bytes.
 */
import sharp from "sharp";
import type { Annotations } from "@shared/package-schema";
import { buildAnnotations } from "./annotations";
import { assemblePackage, type AssembledPackage, type Render } from "./assemble";
import { canvasContext, mergeContext, placeOf, screenContext } from "./context";
import type { DetectedCategory } from "./detect";
import type { ComponentIndex, FigmaNode } from "./figma-types";
import { figmaNodeLink } from "./figma-url";
import type { ScanScreen } from "./scan-file";
import { assertValidPackageZip, writePackageZip } from "./zip";

const W = 430;
const H = 932;
const FILE_KEY = "SAMPLEfile0001";

interface SampleComponent {
  id: string;
  name: string;
  /** Component set name when the component is a variant. */
  set?: string;
  /** Description of the component set (or component). */
  description?: string;
}

interface Block {
  y: number;
  h: number;
  color: string;
  label?: string;
  /** Makes the block an INSTANCE of this component. */
  component?: SampleComponent;
  /** Dev Mode annotation label on the block. */
  annotation?: string;
  /** More children (frame px, relative to the screen's top-left) — B16 element tree. */
  extra?: Nested[];
}

/** A nested node of the sample tree, in frame px (B16). */
interface Nested {
  id: string;
  name: string;
  type: string;
  box: [number, number, number, number];
  color?: string;
  radius?: number;
  text?: string;
  componentId?: string;
  props?: FigmaNode;
  children?: Nested[];
}

const GALLERY: SampleComponent = { id: "20:1", name: "image-VGallery" };
const STICKY_CTA: SampleComponent = { id: "20:2", name: "Sticky CTA" };
const GWP_CELL: SampleComponent = { id: "20:3", name: "Type=Reached", set: "SuperListCell-GWP", description: "Shows the free gift progress in the cart." };
const REVIEWS: SampleComponent = { id: "20:4", name: "PDP REVIEWS" };
const START_BUTTON: SampleComponent = { id: "20:5", name: "Start Button" };
const BUTTON: SampleComponent = { id: "20:6", name: "Type=Secondary", set: "Button" };
const HEART: SampleComponent = { id: "20:7", name: "Icon/Heart" };
const COMPONENTS = [GALLERY, STICKY_CTA, GWP_CELL, REVIEWS, START_BUTTON, BUTTON, HEART];

const label = (id: string, text: string, box: Nested["box"]): Nested => ({ id, name: text, type: "TEXT", box, text, color: "#542338" });

/** The long PDP's Details content (B16 element tree; drawn into its image too). */
const SIZE_CARD: Nested[] = [
  {
    id: "I101:4;30:1",
    name: "Size card",
    type: "FRAME",
    box: [40, 800, 350, 120],
    color: "#FFFFFF",
    radius: 12,
    props: {
      id: "",
      name: "",
      type: "",
      layoutMode: "VERTICAL",
      paddingTop: 16,
      paddingRight: 16,
      paddingBottom: 16,
      paddingLeft: 16,
      itemSpacing: 8,
      primaryAxisAlignItems: "MIN",
      counterAxisAlignItems: "MIN",
      effects: [{ type: "DROP_SHADOW", color: { r: 0, g: 0, b: 0, a: 0.08 }, offset: { x: 0, y: 2 }, radius: 8 }],
    },
    children: [
      label("I101:4;30:2", "Size guide", [56, 816, 200, 16]),
      {
        id: "I101:4;30:3",
        name: "Add button",
        type: "INSTANCE",
        componentId: BUTTON.id,
        box: [56, 848, 200, 48],
        color: "#542338",
        radius: 8,
        props: {
          id: "",
          name: "",
          type: "",
          componentProperties: { Type: { type: "VARIANT", value: "Secondary" } },
          layoutMode: "HORIZONTAL",
          paddingTop: 12,
          paddingRight: 16,
          paddingBottom: 12,
          paddingLeft: 16,
          itemSpacing: 8,
          primaryAxisAlignItems: "CENTER",
          counterAxisAlignItems: "CENTER",
        },
        children: [
          {
            id: "I101:4;30:3;7:1",
            name: "ic_heart",
            type: "INSTANCE",
            componentId: HEART.id,
            box: [72, 860, 24, 24],
            children: [{ id: "I101:4;30:3;7:2", name: "Vector", type: "VECTOR", box: [76, 864, 16, 16], color: "#FFFFFF" }],
          },
          { ...label("I101:4;30:3;7:3", "Save", [104, 864, 100, 16]), color: "#FFFFFF" },
        ],
      },
    ],
  },
  { id: "I101:4;30:4", name: "Swatch image", type: "RECTANGLE", box: [40, 940, 160, 160], radius: 8, props: { id: "", name: "", type: "", fills: [{ type: "IMAGE", scaleMode: "FILL", imageRef: "sample" }] } },
];

/** The `components` / `componentSets` maps Figma returns next to the nodes. */
const COMPONENT_INDEX: ComponentIndex = {
  components: Object.fromEntries(COMPONENTS.map((c) => [c.id, { name: c.name, ...(c.set ? { componentSetId: `set-${c.id}` } : {}) }])),
  componentSets: Object.fromEntries(
    COMPONENTS.filter((c) => c.set).map((c) => [`set-${c.id}`, { name: c.set!, ...(c.description ? { description: c.description } : {}) }]),
  ),
};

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
  { y: 120, h: 420, color: "#C5587A", label: "Product image", component: GALLERY },
  { y: 560, h: 40, color: "#542338", label: "Product title" },
  { y: 616, h: 24, color: "#8A6D5B", label: "Price" },
  { y: 660, h: 56, color: "#1F1F1F", label: "Add to bag", component: STICKY_CTA },
];

const SCREENS: SampleScreen[] = [
  { id: "101:1", name: "SPLASH SCREEN", label: null, category: "c1", x: 0, y: 0, height: H, background: "#F8F4F2", blocks: [{ y: 380, h: 120, color: "#542338", label: "Logo" }] },
  { id: "101:2", name: "WELCOME", label: null, category: "c1", x: 500, y: 0, height: H, background: "#FFFFFF", blocks: [header("#C5587A"), { y: 700, h: 56, color: "#1F1F1F", label: "Get started", component: START_BUTTON, annotation: "Tap opens sign up" }, tabBar] },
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
    blocks: [...pdpBlocks, { y: 760, h: 600, color: "#E9DCD5", label: "Details", extra: SIZE_CARD }, { y: 1400, h: 500, color: "#D8C3B8", label: "Reviews", component: REVIEWS }],
  },
  { id: "101:5", name: "CART", label: null, category: "c3", x: 4000, y: 0, height: H, background: "#FFFFFF", blocks: [header("#542338"), { y: 140, h: 160, color: "#E9DCD5", label: "Line item", component: GWP_CELL }, { y: 760, h: 56, color: "#1F1F1F", label: "Checkout" }] },
  { id: "101:6", name: "CART", label: null, category: "c3", x: 4500, y: 0, height: H, background: "#FFFFFF", blocks: [header("#542338"), { y: 140, h: 160, color: "#E9DCD5", label: "Line item", component: GWP_CELL }, { y: 760, h: 56, color: "#1F1F1F", label: "Checkout" }] },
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

function nestedRects(list: Nested[], scale: number): string {
  return list
    .map((n) => {
      const [x, y, w, h] = n.box.map((v) => v * scale);
      const fill = n.type === "RECTANGLE" ? "#B98A74" : n.color;
      const rect = fill && n.type !== "TEXT" ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${(n.radius ?? 0) * scale}" fill="${fill}"/>` : "";
      const text = n.type === "TEXT" && n.color ? `<rect x="${x}" y="${y + 3 * scale}" width="${w * 0.6}" height="${h - 6 * scale}" fill="${n.color}"/>` : "";
      return rect + text + nestedRects(n.children ?? [], scale);
    })
    .join("");
}

async function render(s: SampleScreen, scale: 1 | 2): Promise<Buffer> {
  const rects = s.blocks
    .map((b) => `<rect x="${24 * scale}" y="${b.y * scale}" width="${(W - 48) * scale}" height="${b.h * scale}" rx="${8 * scale}" fill="${b.color}"/>${nestedRects(b.extra ?? [], scale)}`)
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${s.height * scale}"><rect width="100%" height="100%" fill="${s.background}"/>${rects}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function nestedNode(s: SampleScreen, n: Nested): FigmaNode {
  const { id: _id, name: _name, type: _type, ...props } = n.props ?? { id: "", name: "", type: "" };
  void _id;
  void _name;
  void _type;
  return {
    ...props,
    id: n.id,
    name: n.name,
    type: n.type,
    absoluteBoundingBox: { x: s.x + n.box[0], y: s.y + n.box[1], width: n.box[2], height: n.box[3] },
    ...(n.componentId ? { componentId: n.componentId } : {}),
    ...(n.radius !== undefined ? { cornerRadius: n.radius } : {}),
    ...(n.color && !props.fills ? { fills: [{ type: "SOLID", color: hexToFigma(n.color) }] } : {}),
    ...(n.type === "TEXT"
      ? {
          characters: n.text ?? n.name,
          style: { fontFamily: "Gotham", fontPostScriptName: "Gotham-Book", fontWeight: 400, fontSize: 14, lineHeightPx: 16, letterSpacing: 0, textAlignHorizontal: "LEFT" },
        }
      : {}),
    ...(n.children ? { children: n.children.map((c) => nestedNode(s, c)) } : {}),
  };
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
      type: b.component ? "INSTANCE" : "FRAME",
      ...(b.component ? { componentId: b.component.id } : {}),
      ...(b.annotation ? { annotations: [{ label: b.annotation, properties: [{ type: "fills" }] }] } : {}),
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
        ...(b.extra ?? []).map((n) => nestedNode(s, n)),
      ],
    })),
  };
}

/** The page around the screens: a label above the first CART and a Note under PDP - DEFAULT (design notes, B15). */
function page(): FigmaNode {
  const text = (id: string, characters: string, x: number, y: number): FigmaNode => ({
    id,
    name: characters,
    type: "TEXT",
    characters,
    absoluteBoundingBox: { x, y, width: 260, height: 20 },
  });
  return {
    id: "100:1",
    name: "App Design",
    type: "CANVAS",
    children: [
      ...SCREENS.map(tree),
      text("102:1", "Cart with a free gift (GWP reached)", 4000, -60),
      text("102:3", "cart & wishlist", 4000, -320),
      {
        id: "102:4",
        name: "Note",
        type: "INSTANCE",
        absoluteBoundingBox: { x: 4000, y: -260, width: 600, height: 80 },
        children: [text("I102:4;1:1", "Cart content is editable in the CMS.", 4010, -250)],
      },
      {
        id: "102:2",
        name: "Note",
        type: "INSTANCE",
        absoluteBoundingBox: { x: 2000, y: 960, width: 300, height: 80 },
        children: [text("I102:2;1:1", "Sale price: the price turns red and shows the old price.", 2010, 970)],
      },
    ],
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
  const canvas = canvasContext(page(), screens, CATEGORIES);
  for (const s of SCREENS) {
    const key = s.id.replace(":", "-");
    renders.set(key, { png: await render(s, 2), scale: 2 });
    const a = buildAnnotations(tree(s), { "S:font-bold": { name: "Font Group/Fonts/Bold" } }, undefined, COMPONENT_INDEX);
    const screen = screens.find((x) => x.key === key)!;
    const { section, heading } = placeOf(CATEGORIES.find((c) => c.key === screen.categoryKey));
    a.designContext = mergeContext(section, heading, [...(canvas.get(key) ?? []), ...screenContext(tree(s), COMPONENT_INDEX).items]);
    annotations.set(key, a);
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
