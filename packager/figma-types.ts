/** The subset of the Figma REST node shape the packager reads. */

export interface FigmaBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FigmaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface FigmaPaint {
  type: string;
  visible?: boolean;
  opacity?: number;
  color?: FigmaColor;
}

export interface FigmaTypeStyle {
  fontFamily?: string;
  fontPostScriptName?: string | null;
  fontStyle?: string;
  fontWeight?: number;
  fontSize?: number;
  lineHeightPx?: number;
  letterSpacing?: number;
  textCase?: string;
}

export interface FigmaNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  absoluteBoundingBox?: FigmaBox | null;
  children?: FigmaNode[];
  /** TEXT only */
  characters?: string;
  style?: FigmaTypeStyle;
  characterStyleOverrides?: number[];
  styleOverrideTable?: Record<string, FigmaTypeStyle & { fills?: FigmaPaint[] }>;
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  /** style ids keyed by kind (`fill`, `stroke`, `text`, …) */
  styles?: Record<string, string>;
  /** INSTANCE only: id of the main component (key into the response's `components` map). */
  componentId?: string;
}

export interface FigmaComponentMeta {
  name: string;
  key?: string;
  /** Set when the component is a variant of a component set. */
  componentSetId?: string;
}

/** The `components` / `componentSets` maps of a nodes response entry (B11). */
export interface ComponentIndex {
  components?: Record<string, FigmaComponentMeta>;
  componentSets?: Record<string, { name: string; key?: string }>;
}

export interface FigmaStyleMeta {
  name: string;
  styleType?: string;
}

export interface FigmaNodesResponse {
  name: string;
  lastModified: string;
  version: string;
  nodes: Record<string, ({ document: FigmaNode; styles?: Record<string, FigmaStyleMeta> } & ComponentIndex) | null>;
}
