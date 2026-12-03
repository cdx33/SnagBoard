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
}

export interface FigmaStyleMeta {
  name: string;
  styleType?: string;
}

export interface FigmaNodesResponse {
  name: string;
  lastModified: string;
  version: string;
  nodes: Record<string, { document: FigmaNode; styles?: Record<string, FigmaStyleMeta> } | null>;
}
