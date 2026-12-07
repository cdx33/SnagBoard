import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { FEATURE_KINDS, FEATURE_KIND_PLURAL, FEATURE_STATUS_LABEL } from "@shared/features";
import { firstLine } from "@/lib/issues/rules";
import { projectUrl, snagId, utcStamp } from "./format";
import type { ExportDataset, ExportFeature } from "./types";

/**
 * Feature checklist (`snag-features@1`, PACKAGE-FORMAT §2.3): status and states per feature and platform, screens,
 * open issues. Data for `features.md` and the feature-checklist Send template.
 */

export const FEATURES_FORMAT = "snag-features@1";
const SCREEN_NAMES = 5;

type FeaturesInput = Pick<ExportDataset, "project" | "exportedAt" | "appUrl" | "screens" | "features">;

/** Checked = any status but Not checked (SPEC §8). */
export function coverage(features: readonly ExportFeature[], p: Platform): { checked: number; total: number } {
  return { checked: features.filter((f) => (f.platforms[p]?.status ?? "not_checked") !== "not_checked").length, total: features.length };
}

function feature(d: FeaturesInput, f: ExportFeature): string[] {
  const platforms = d.project.platforms;
  const names = new Map(d.screens.map((s) => [s.key, s.displayName]));
  const status = platforms.map((p) => `${PLATFORM_LABEL[p]} ${FEATURE_STATUS_LABEL[f.platforms[p]?.status ?? "not_checked"]}`).join(" · ");
  const lines = [`### ${f.name}${f.vendor ? ` (${f.vendor})` : ""}`, `- **Status:** ${status}`];
  if (f.statesToCheck.length > 0) {
    const parts = platforms.map((p) => {
      const done = f.platforms[p]?.statesChecked ?? [];
      const missing = f.statesToCheck.filter((s) => !done.includes(s));
      const base = `${PLATFORM_LABEL[p]} ${f.statesToCheck.length - missing.length} / ${f.statesToCheck.length}`;
      return missing.length > 0 && missing.length < f.statesToCheck.length ? `${base} (not checked: ${missing.join(", ")})` : base;
    });
    lines.push(`- **States:** ${parts.join(" · ")}`);
  }
  const screenNames = f.screens.slice(0, SCREEN_NAMES).map((k) => names.get(k) ?? k);
  lines.push(
    `- **Screens:** ${
      f.screens.length === 0 ? "not detected on a screen" : `${f.screens.length} — ${screenNames.join(", ")}${f.screens.length > SCREEN_NAMES ? ", …" : ""}`
    }`,
  );
  lines.push(`- **Open issues:** ${f.openIssues.length ? f.openIssues.map(snagId).join(", ") : "none"}`);
  if (f.assignee) lines.push(`- **Assignee:** ${f.assignee}`);
  if (f.notes) lines.push(`- **Notes:** ${firstLine(f.notes, 200)}`);
  return lines;
}

export function renderFeatures(d: FeaturesInput): string {
  const platforms = d.project.platforms;
  const out = [
    `# Feature checklist — ${d.project.name}`,
    `- Project: ${projectUrl(d)}`,
    `- Exported: ${utcStamp(d.exportedAt)} · Round ${d.project.currentRound}`,
    `- Platforms: ${platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}`,
    `- Coverage: ${platforms
      .map((p) => {
        const c = coverage(d.features, p);
        return `${PLATFORM_LABEL[p]} ${c.checked} / ${c.total} checked`;
      })
      .join(" · ")}`,
    "",
    `<!-- ${FEATURES_FORMAT} -->`,
    "",
  ];
  if (d.features.length === 0) out.push("No features in this project yet.", "");
  for (const kind of FEATURE_KINDS) {
    const list = d.features.filter((f) => f.kind === kind);
    if (list.length === 0) continue;
    out.push(`## ${FEATURE_KIND_PLURAL[kind]}`, "");
    for (const f of list) out.push(...feature(d, f), "");
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}
