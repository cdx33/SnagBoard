/** Optional `--token-names tokens.json` enrichment (docs/PACKAGER.md). Pure. */

export interface TokenFont {
  name: string;
  family: string;
  style: string;
  size: number;
}

export interface TokenNames {
  /** uppercase `#RRGGBB` → name */
  colors: Record<string, string>;
  fonts: TokenFont[];
}

export const EMPTY_TOKENS: TokenNames = { colors: {}, fonts: [] };

/**
 * `{ "Raspberry": "#C5587A", "Font Group/Fonts/Bold": "Font(family: \"Gotham\", style: Medium, size: 14, …)" }`
 * → colour and font maps. Unknown values are ignored.
 */
export function parseTokenNames(input: unknown): TokenNames {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("tokens.json must be an object like { \"Raspberry\": \"#C5587A\" }");
  }
  const out: TokenNames = { colors: {}, fonts: [] };
  for (const [name, raw] of Object.entries(input)) {
    if (typeof raw !== "string") continue;
    const value = raw.trim();
    const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value);
    if (hex) {
      const key = `#${hex[1].toUpperCase()}`;
      if (!out.colors[key]) out.colors[key] = name;
      continue;
    }
    const font = /^Font\s*\((.*)\)$/is.exec(value);
    if (font) {
      const field = (k: string) => new RegExp(`${k}\\s*:\\s*("([^"]*)"|[^,)]+)`, "i").exec(font[1]);
      const family = field("family");
      const style = field("style");
      const size = field("size");
      if (family && style && size && Number.isFinite(Number(size[1].trim()))) {
        out.fonts.push({
          name,
          family: (family[2] ?? family[1]).trim(),
          style: (style[2] ?? style[1]).trim(),
          size: Number(size[1].trim()),
        });
      }
    }
  }
  return out;
}

export function fontTokenName(tokens: TokenNames, family: string, style: string, size: number): string | null {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  return (
    tokens.fonts.find((f) => norm(f.family) === norm(family) && norm(f.style) === norm(style) && f.size === size)?.name ??
    null
  );
}
