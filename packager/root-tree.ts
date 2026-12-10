/** The root node as scan reads it: children at depth 2, non-archive sections again at depth 2 (docs/PACKAGER.md). */
import type { FigmaClient } from "./figma-client";
import type { FigmaNode } from "./figma-types";

export async function loadRootTree(
  client: FigmaClient,
  rootId: string,
  includeArchive: boolean,
): Promise<{ root: FigmaNode; name: string; lastModified: string; version: string }> {
  const res = await client.nodes([rootId], 2);
  const root = res.nodes[rootId]?.document as FigmaNode;
  // Load section children one level deeper so label frames inside sections can be read.
  if (root.type === "CANVAS" || root.type === "SECTION") {
    const sections = (root.children ?? []).filter(
      (c) => c.type === "SECTION" && c.visible !== false && (includeArchive || !/archive/i.test(c.name)),
    );
    if (sections.length > 0) {
      const deep = await client.nodes(sections.map((s) => s.id), 2);
      for (const s of sections) {
        const loaded = deep.nodes[s.id]?.document;
        if (loaded?.children) s.children = loaded.children;
      }
    }
  }
  return { root, name: res.name, lastModified: res.lastModified, version: res.version };
}
