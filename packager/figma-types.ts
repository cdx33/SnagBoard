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
  /** Dev Mode annotations — only when the REST response carries them (B15; read defensively). */
  annotations?: FigmaAnnotation[];
}

/** A Dev Mode annotation as the Plugin API describes it; the REST API may or may not return these. */
export interface FigmaAnnotation {
  label?: string;
  labelMarkdown?: string;
  properties?: { type?: string }[];
}

export interface FigmaComponentMeta {
  name: string;
  key?: string;
  /** Set when the component is a variant of a component set. */
  componentSetId?: string;
  description?: string;
}

/** The `components` / `componentSets` maps of a nodes response entry (B11). */
export interface ComponentIndex {
  components?: Record<string, FigmaComponentMeta>;
  componentSets?: Record<string, { name: string; key?: string; description?: string }>;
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

/** `GET /v1/files/<key>/comments` entry (the subset the packager reads, B15). */
export interface FigmaComment {
  id: string;
  message: string;
  parent_id?: string | null;
  user?: { handle?: string } | null;
  created_at?: string;
  resolved_at?: string | null;
  /** `Vector` {x, y}, `FrameOffset` {node_id, node_offset}, `Region` {x, y, …}, `FrameOffsetRegion` {node_id, …}. */
  client_meta?: { x?: number; y?: number; node_id?: string | string[]; node_offset?: { x: number; y: number } } | null;
}
