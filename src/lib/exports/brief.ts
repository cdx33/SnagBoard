import { compareLayout } from "./compare";
import { compareUrl, countsLine, filterText, issueUrl, projectUrl, stepUrl, utcStamp, whereText } from "./format";
import type { ExportDataset, ExportScreen } from "./types";
import { firstLine } from "@/lib/issues/rules";

/**
 * `brief.md` (SPEC §9): project facts, counts, then per category → per screen its URLs and issues.
 * Data only — it describes what the numbers and links are and never tells the reader what to do.
 */

function screenBlock(d: ExportDataset, s: ExportScreen): string[] {
  const { tileCount } = compareLayout({ w: s.imageW, h: s.imageH }, s.buildShot);
  const tiles = Array.from({ length: tileCount }, (_, n) => `[${n + 1}](${compareUrl(d, s.key, n + 1)})`).join(" · ");
  const issues = d.issues.filter((i) => i.screenKey === s.key);
  const lines = [
    `### Step ${s.step} · ${s.displayName}${s.stateLabel ? ` (${s.stateLabel})` : ""}`,
    `- Step: ${stepUrl(d, s.key)}`,
    `- Design image: ${s.imageUrl} (${s.imageW}×${s.imageH})`,
    `- Build shot: ${s.buildShot ? `${s.buildShot.url} (${s.buildShot.width}×${s.buildShot.height}, round ${s.buildShot.round})` : "none"}`,
    `- Compare tiles${s.buildShot ? "" : " (design only)"}: ${tiles}`,
    `- Annotations: ${s.annotationsUrl ?? "none"}`,
    `- Reviewed: ${s.reviewed ? "yes" : "no"}`,
    `- Issues: ${issues.length === 0 ? "none" : issues.length}`,
  ];
  for (const i of issues) {
    lines.push(`  - #${i.number} · ${i.severity} · ${i.elementName} — ${firstLine(i.body, 100)} (${whereText(i)}) ${issueUrl(d, i.screenKey, i.number)}`);
  }
  return lines;
}

export function renderBrief(d: ExportDataset): string {
  const c = d.counts;
  const reviewed = d.screens.filter((s) => s.reviewed).length;
  const withShot = d.screens.filter((s) => s.buildShot).length;
  const base = `${d.appUrl}/api/p/${d.project.slug}`;
  const out: string[] = [
    `# Snagboard brief — ${d.project.name}`,
    `- Project: ${projectUrl(d)}`,
    `- Figma: ${d.project.figmaUrl}`,
    `- Exported: ${utcStamp(d.exportedAt)} · Round ${d.project.currentRound}`,
    `- Device: ${d.project.device.width} px wide, ${d.project.device.viewportHeight} px viewport height`,
    `- Screens: ${d.screens.length} · with build shot ${withShot} · reviewed ${reviewed}`,
    `- First pass: ${d.project.firstPassCompletedAt ? `complete (${d.project.firstPassCompletedAt.slice(0, 10)})` : "not complete"}`,
    `- Project counts: ${c.open} open (P1 ${c.bySeverity.P1} · P2 ${c.bySeverity.P2} · P3 ${c.bySeverity.P3}) · ${c.resolved} resolved · ${c.wontFix} won't fix · ${c.suggested} suggested · persisting ${c.persisting} · not re-checked yet ${c.notRechecked} · new this round ${c.newThisRound}`,
    `- Listed below: ${countsLine(d.issues)} · Filter: ${filterText(d.filter)}`,
    "",
    "## About this data",
    "- Issue positions are fractions from 0 to 1 of the width and height of the target image (the design, or the build shot).",
    "- A pin has x and y; a box also has w and h. Percentages in the lists below are those fractions × 100.",
    "- Compare tiles show the design on the left and the current build shot on the right, 600 px wide each, at most 1600 px high per tile.",
    "- Annotation files list the text layers of a design with their boxes, fonts and colours, in Figma frame units.",
    "- Suggested issues come from Claude and are not counted until a person accepts them.",
    `- Other formats: [Markdown report](${base}/export.md) · [Jira CSV](${base}/export.csv) · [JSON](${base}/export.json)`,
    "",
  ];
  for (const cat of d.categories) {
    const screens = d.screens.filter((s) => s.categoryKey === cat.key);
    if (screens.length === 0) continue;
    out.push(`## ${cat.name}`, "");
    for (const s of screens) out.push(...screenBlock(d, s), "");
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}
