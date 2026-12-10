import { z } from "zod";
import { designContextSchema } from "./design-context";
import { treeSchema } from "./design-tree";

/**
 * Design package contract — `snagpkg` version 1 (docs/PACKAGE-FORMAT.md §1).
 * Used by the import wizard (browser) and the packager (Node).
 */

export const PACKAGE_FORMAT = "snagpkg";
export const PACKAGE_VERSION = 1;
export const WRONG_VERSION_MESSAGE = "This package was made by a different packager version";

/** Figma node id with `:` → `-`, e.g. `101-530`. Instance ids (`I1:2;3:4`) are never screens. */
export const screenKeySchema = z.string().regex(/^\d+-\d+$/, "Screen key must look like 101-530");
export const figmaNodeIdSchema = z.string().regex(/^\d+:\d+$/, "Figma node id must look like 101:530");
export const hexColorSchema = z.string().regex(/^#[0-9A-F]{6}$/, "Colour must be uppercase #RRGGBB");

const positiveInt = z.number().int().positive();
export const boxSchema = z.object({ x: z.number(), y: z.number(), w: z.number().nonnegative(), h: z.number().nonnegative() });
const box = boxSchema;

export const categorySchema = z.object({
  key: z.string().min(1),
  name: z.string().min(1),
  order: positiveInt,
  source: z.enum(["heading", "section", "fallback"]),
});

export const screenSchema = z.object({
  key: screenKeySchema,
  figmaNodeId: figmaNodeIdSchema,
  figmaName: z.string(),
  displayName: z.string().min(1),
  stateLabel: z.string().nullable(),
  categoryKey: z.string().min(1),
  order: positiveInt,
  frame: z.object({ x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive() }),
  image: z.object({
    path: z.string().regex(/^screens\/[^/]+\.(webp|png)$/),
    width: positiveInt,
    height: positiveInt,
    scale: z.union([z.literal(1), z.literal(2)]),
  }),
  thumb: z.object({ path: z.string().regex(/^thumbs\/[^/]+\.webp$/), width: positiveInt, height: positiveInt }),
  hash: z.string().regex(/^[0-9a-f]{16}$/, "hash must be 16 hex chars"),
  annotationsPath: z.string().regex(/^annotations\/[^/]+\.json$/),
  figmaLink: z.url(),
});

export const variantGroupSchema = z.object({
  key: z.string().min(1),
  phoneKey: screenKeySchema,
  fullKey: screenKeySchema,
  similarity: z.number().min(0).max(1),
  reason: z.string(),
});

export const duplicateGroupSchema = z.object({
  key: z.string().min(1),
  screenKeys: z.array(screenKeySchema).min(2),
  reason: z.string(),
});

const manifestShape = z.object({
  format: z.literal(PACKAGE_FORMAT),
  version: z.literal(PACKAGE_VERSION),
  packageId: z.string().regex(/^pkg_[A-Za-z0-9]+$/),
  createdAt: z.iso.datetime({ offset: true }),
  generator: z.string(),
  source: z.object({
    figmaFileKey: z.string().min(1),
    figmaFileName: z.string(),
    rootNodeId: figmaNodeIdSchema,
    rootNodeName: z.string(),
    rootNodeType: z.enum(["CANVAS", "SECTION", "FRAME"]),
    figmaUrl: z.url(),
  }),
  device: z.object({ width: z.number().positive(), viewportHeight: z.number().positive() }),
  categories: z.array(categorySchema).min(1),
  screens: z.array(screenSchema).min(1),
  variantGroups: z.array(variantGroupSchema).default([]),
  duplicateGroups: z.array(duplicateGroupSchema).default([]),
  excluded: z.array(z.object({ figmaNodeId: z.string(), figmaName: z.string(), reason: z.string() })).default([]),
  tokenNames: z
    .object({
      colors: z.record(hexColorSchema, z.string()).optional(),
      fonts: z
        .array(z.object({ name: z.string(), family: z.string(), style: z.string(), size: z.number().positive() }))
        .optional(),
    })
    .optional(),
  warnings: z.array(z.string()).default([]),
});

/**
 * Manifest with the cross-reference rules from PACKAGE-FORMAT §1.
 * A wrong `format`/`version` short-circuits with the "different packager version" message.
 */
export const manifestSchema = z
  .unknown()
  .superRefine((value, ctx) => {
    const v = value as { format?: unknown; version?: unknown } | null;
    if (typeof v !== "object" || v === null || v.format !== PACKAGE_FORMAT || v.version !== PACKAGE_VERSION) {
      ctx.addIssue({ code: "custom", message: WRONG_VERSION_MESSAGE, path: ["version"], fatal: true });
    }
  })
  .pipe(manifestShape)
  .superRefine((m, ctx) => {
    const categoryKeys = new Set<string>();
    m.categories.forEach((c, i) => {
      if (categoryKeys.has(c.key)) ctx.addIssue({ code: "custom", message: `Duplicate category key "${c.key}"`, path: ["categories", i, "key"] });
      categoryKeys.add(c.key);
    });

    const screenKeys = new Set<string>();
    m.screens.forEach((s, i) => {
      const at = ["screens", i];
      if (screenKeys.has(s.key)) ctx.addIssue({ code: "custom", message: `Duplicate screen key "${s.key}"`, path: [...at, "key"] });
      screenKeys.add(s.key);
      if (s.figmaNodeId.replace(":", "-") !== s.key)
        ctx.addIssue({ code: "custom", message: `Screen key "${s.key}" does not match figmaNodeId "${s.figmaNodeId}"`, path: [...at, "key"] });
      if (!categoryKeys.has(s.categoryKey))
        ctx.addIssue({ code: "custom", message: `Screen "${s.key}" refers to unknown category "${s.categoryKey}"`, path: [...at, "categoryKey"] });
      const ratio = s.image.width / s.frame.width;
      if (Math.abs(ratio - s.image.scale) > s.image.scale * 0.01)
        ctx.addIssue({
          code: "custom",
          message: `Screen "${s.key}": image width ${s.image.width} does not match frame width ${s.frame.width} × scale ${s.image.scale}`,
          path: [...at, "image", "width"],
        });
    });

    const inVariant = new Set<string>();
    m.variantGroups.forEach((g, i) => {
      for (const field of ["phoneKey", "fullKey"] as const) {
        const key = g[field];
        if (!screenKeys.has(key)) ctx.addIssue({ code: "custom", message: `Variant group "${g.key}" refers to unknown screen "${key}"`, path: ["variantGroups", i, field] });
        if (inVariant.has(key)) ctx.addIssue({ code: "custom", message: `Screen "${key}" is in more than one variant group`, path: ["variantGroups", i, field] });
        inVariant.add(key);
      }
    });

    const inDuplicate = new Set<string>();
    m.duplicateGroups.forEach((g, i) => {
      g.screenKeys.forEach((key, j) => {
        if (!screenKeys.has(key)) ctx.addIssue({ code: "custom", message: `Duplicate group "${g.key}" refers to unknown screen "${key}"`, path: ["duplicateGroups", i, "screenKeys", j] });
        if (inDuplicate.has(key)) ctx.addIssue({ code: "custom", message: `Screen "${key}" is in more than one duplicate group`, path: ["duplicateGroups", i, "screenKeys", j] });
        inDuplicate.add(key);
      });
    });
  });

export type Manifest = z.infer<typeof manifestShape>;
export type ManifestScreen = z.infer<typeof screenSchema>;
export type ManifestCategory = z.infer<typeof categorySchema>;
export type VariantGroup = z.infer<typeof variantGroupSchema>;
export type DuplicateGroup = z.infer<typeof duplicateGroupSchema>;

// ---------- annotations/<screenKey>.json (all coordinates in frame units) ----------

export const fontSpecSchema = z.object({
  family: z.string(),
  style: z.string(),
  weight: z.number(),
  size: z.number().positive(),
  lineHeightPx: z.number().nullable(),
  letterSpacingPx: z.number(),
});

export const annotationTextSchema = z.object({
  nodeId: z.string(),
  name: z.string(),
  text: z.string().max(120),
  box,
  font: fontSpecSchema.extend({ textCase: z.string().nullable().optional() }),
  color: hexColorSchema.nullable(),
  opacity: z.number().min(0).max(1),
  styleName: z.string().nullable(),
  mixed: z.boolean(),
});

/** A visible component instance (PACKAGE-FORMAT §1, B11). `componentName` = component set name for variants. */
export const annotationComponentSchema = z.object({
  nodeId: z.string(),
  name: z.string(),
  componentName: z.string().nullable(),
  variant: z.string().nullable().optional(),
  box,
});

export const annotationsSchema = z.object({
  screenKey: screenKeySchema,
  frame: z.object({ width: z.number().positive(), height: z.number().positive() }),
  texts: z.array(annotationTextSchema),
  layers: z.array(z.object({ nodeId: z.string(), name: z.string(), box })),
  /** Optional: packages made before B11 have none. */
  components: z.array(annotationComponentSchema).optional(),
  /** Optional: the designer's context around the screen (B15, PACKAGE-FORMAT §1). Packages made before B15 have none. */
  designContext: designContextSchema.optional(),
  /** Optional: every visible node as a compact tree (B16, PACKAGE-FORMAT §1). Packages made before B16 have none. */
  tree: treeSchema.optional(),
  colors: z.array(
    z.object({
      hex: hexColorSchema,
      name: z.string().nullable().optional(),
      uses: z.number().int().nonnegative(),
      kinds: z.array(z.enum(["text", "fill", "stroke"])),
    }),
  ),
  fonts: z.array(fontSpecSchema.extend({ name: z.string().nullable().optional(), uses: z.number().int().nonnegative() })),
});

export type Annotations = z.infer<typeof annotationsSchema>;
export type AnnotationText = z.infer<typeof annotationTextSchema>;
export type AnnotationComponent = z.infer<typeof annotationComponentSchema>;
