/** Human-readable summaries printed by scan and build. Pure string builders. */
import type { Manifest } from "@shared/package-schema";
import type { ScanFile } from "./scan-file";
import type { PairCandidate } from "./variants";

export function table(headers: string[], rows: (string | number)[][]): string {
  const cells = [headers, ...rows.map((r) => r.map(String))];
  const widths = headers.map((_, i) => Math.max(...cells.map((r) => (r[i] ?? "").length)));
  const line = (r: string[]) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join("  ").trimEnd();
  return [line(cells[0]), widths.map((w) => "─".repeat(w)).join("  "), ...cells.slice(1).map(line)].join("\n");
}

function countBy<T>(items: T[], key: (t: T) => string): Map<string, number> {
  const out = new Map<string, number>();
  for (const it of items) out.set(key(it), (out.get(key(it)) ?? 0) + 1);
  return out;
}

export function scanSummary(scan: ScanFile, scanPath: string): string {
  const rows = [...scan.categories]
    .sort((a, b) => a.order - b.order)
    .map((c) => {
      const s = scan.screens.filter((x) => x.categoryKey === c.key);
      return [c.name, s.filter((x) => x.include).length, s.filter((x) => !x.include).length, s.filter((x) => x.kind === "phone").length, s.filter((x) => x.kind === "full").length];
    });
  const included = scan.screens.filter((s) => s.include).length;
  const off = scan.screens.length - included;
  const reasons = [...countBy(scan.excluded, (e) => e.reason)].map(([r, n]) => `${r} ${n}`).join(" · ");
  return [
    "",
    `${scan.source.figmaFileName} › ${scan.source.rootNodeName}`,
    `Device ${scan.device.width} × ${scan.device.viewportHeight} · ${included} screens included${off ? ` · ${off} off (include: false)` : ""} · ${scan.categories.length} categories`,
    "",
    table(["Category", "Included", "Off", "Phone", "Full"], rows),
    "",
    `Excluded ${scan.excluded.length}: ${reasons || "none"}`,
    ...warnings(scan.warnings),
    "",
    `Scan file: ${scanPath}`,
    `Next: review the list, then run npm run package:build -- --scan ${scanPath}`,
  ].join("\n");
}

export function buildSummary(opts: {
  manifest: Manifest;
  pairs: PairCandidate[];
  outPath: string;
  sizeBytes: number;
  seconds: number;
  names: ReadonlyMap<string, string>;
}): string {
  const { manifest: m, pairs, names } = opts;
  const name = (key: string) => names.get(key) ?? key;
  const rows = m.categories.map((c) => {
    const s = m.screens.filter((x) => x.categoryKey === c.key);
    return [c.name, s.length, s.filter((x) => x.image.scale === 1).length];
  });
  const pairRows = pairs.map((p) => [p.accepted ? "pair" : "no", p.similarity.toFixed(3), name(p.phoneKey), name(p.fullKey)]);
  return [
    "",
    `${m.source.figmaFileName} › ${m.source.rootNodeName} · package ${m.packageId}`,
    `${m.screens.length} screens · ${m.categories.length} categories · ${m.variantGroups.length} phone/full pairs · ${m.duplicateGroups.length} duplicate groups`,
    "",
    table(["Category", "Screens", "Scale 1"], rows),
    "",
    pairRows.length ? table(["Pair?", "Similarity", "Phone", "Full"], pairRows) : "No phone/full candidates.",
    ...m.duplicateGroups.map((d) => `Duplicates: ${d.screenKeys.map(name).join(" = ")}`),
    `Excluded ${m.excluded.length}: ${[...countBy(m.excluded, (e) => e.reason)].map(([r, n]) => `${r} ${n}`).join(" · ") || "none"}`,
    ...warnings(m.warnings),
    "",
    `Package: ${opts.outPath} (${(opts.sizeBytes / 1024 / 1024).toFixed(1)} MB, ${opts.seconds.toFixed(0)} s)`,
  ].join("\n");
}

function warnings(list: string[]): string[] {
  return list.length ? ["", `Warnings (${list.length}):`, ...list.map((w) => `  ! ${w}`)] : [];
}
