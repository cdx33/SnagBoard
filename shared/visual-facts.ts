import { z } from "zod";

/**
 * Visual facts ("Measured", SPEC §9.4): what the server measured on a build-side issue's build shot, per platform.
 * Sizes and offsets are in design (frame) px. Stored on `issues.visual_facts`, shown in the thread, exports and hub.
 */

/** Bumped when the measuring rules change, so old facts can be recomputed. */
export const VISUAL_FACTS_VERSION = 1;

const hex = z.string().regex(/^#[0-9A-F]{6}$/);
const size = z.object({ w: z.number(), h: z.number() });

export const platformFactsSchema = z.object({
  at: z.string(),
  buildShotId: z.string(),
  /** The build position could be mapped to the design (saved alignment, or same shape within 15 %). */
  mapped: z.boolean(),
  colour: z.object({
    /** Median of the 3×3 pixels at the pin (box: at its centre). */
    sampled: hex,
    /** Most common colour in the box (pin: a 24 design-px square around it). */
    dominant: hex,
    /** Most common colour that clearly differs from `dominant` (text or icon), when there is one. */
    ink: hex.nullable(),
    expected: hex.nullable(),
    deltaE: z.number().nullable(),
    match: z.boolean().nullable(),
  }),
  size: z.object({ box: size, expected: size, dw: z.number(), dh: z.number() }).nullable(),
  offset: z.object({ dx: z.number(), dy: z.number() }).nullable(),
});
export type PlatformFacts = z.infer<typeof platformFactsSchema>;

export const visualFactsSchema = z.object({
  v: z.number().int(),
  ios: platformFactsSchema.optional(),
  android: platformFactsSchema.optional(),
});
export type VisualFacts = z.infer<typeof visualFactsSchema>;

const PLATFORM_LABEL = { ios: "iOS", android: "Android" } as const;

function signed(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : r < 0 ? `−${Math.abs(r)}` : "0";
}

/** One platform's facts as one line: "colour #3A3A3A vs expected #542338 · ΔE 18.2 ✗ · box 212×48 vs design 200×44 (+12, +4) · offset +3, −1". */
export function platformFactsText(f: PlatformFacts): string {
  const parts: string[] = [];
  const c = f.colour;
  const seen = c.ink ?? c.sampled;
  if (c.expected && c.deltaE !== null) {
    parts.push(`colour ${seen} vs expected ${c.expected} · ΔE ${c.deltaE.toFixed(1)} ${c.match ? "✓" : "✗"}`);
  } else {
    parts.push(c.ink ? `colours ${c.ink} on ${c.dominant}` : `colour ${seen}`);
  }
  if (f.size) {
    const { box, expected } = f.size;
    parts.push(
      `box ${Math.round(box.w)}×${Math.round(box.h)} vs design ${Math.round(expected.w)}×${Math.round(expected.h)} (${signed(f.size.dw)}, ${signed(f.size.dh)})`,
    );
  }
  if (f.offset) parts.push(`offset ${signed(f.offset.dx)}, ${signed(f.offset.dy)}`);
  if (!f.mapped) parts.push("not mapped to the design");
  return parts.join(" · ");
}

/** Every measured platform: "iOS · colour … ; Android · colour …". Null when nothing was measured. */
export function factsLine(facts: VisualFacts | null | undefined, platforms?: readonly ("ios" | "android")[]): string | null {
  if (!facts) return null;
  const order = platforms ?? (["ios", "android"] as const);
  const lines = order.flatMap((p) => {
    const f = facts[p];
    return f ? [`${PLATFORM_LABEL[p]} · ${platformFactsText(f)}`] : [];
  });
  return lines.length ? lines.join("; ") : null;
}
