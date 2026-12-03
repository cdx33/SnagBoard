/** Parse Figma links (docs/PACKAGER.md "Figma REST calls" §1). Pure. */

export interface FigmaLink {
  fileKey: string;
  /** Root node id in API form (`100:11873`), or null when the link has no node-id. */
  nodeId: string | null;
}

export class FigmaUrlError extends Error {}

export function parseFigmaUrl(input: string): FigmaLink {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new FigmaUrlError("That is not a link. Paste a Figma link like https://www.figma.com/design/<key>/…?node-id=1-2");
  }
  if (!/(^|\.)figma\.com$/i.test(url.hostname)) {
    throw new FigmaUrlError("That is not a Figma link (expected figma.com).");
  }
  const parts = url.pathname.split("/").filter(Boolean);
  const kind = parts[0];
  if (kind !== "design" && kind !== "file" || !parts[1]) {
    throw new FigmaUrlError("Use a Figma design link (figma.com/design/<key>/… or figma.com/file/<key>/…).");
  }
  // /design/<key>/branch/<branchKey>/… → the branch is its own file key.
  const fileKey = parts[2] === "branch" && parts[3] ? parts[3] : parts[1];
  return { fileKey, nodeId: parseNodeId(url.searchParams.get("node-id")) };
}

/** `100-11873` / `100:11873` (URL-decoded) → `100:11873`. */
export function parseNodeId(raw: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim();
  const m = /^(\d+)[-:](\d+)$/.exec(value);
  if (!m) throw new FigmaUrlError(`Cannot read node-id "${value}" in the link.`);
  return `${m[1]}:${m[2]}`;
}

/** Link to a node, in the format the manifest uses. */
export function figmaNodeLink(fileKey: string, nodeId: string): string {
  return `https://www.figma.com/design/${fileKey}/?node-id=${nodeId.replace(":", "-")}`;
}
