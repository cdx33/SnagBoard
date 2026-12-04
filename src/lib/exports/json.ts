import { EXPORT_FORMAT, type SnagExport } from "@shared/export-schema";
import { compareLayout } from "./compare";
import { compareUrl, cropUrl, issueUrl, projectUrl, snagId, stepUrl } from "./format";
import type { ExportDataset } from "./types";

/** `export.json` — the `snag-export@1` dump (SPEC §9). */
export function buildExportJson(d: ExportDataset): SnagExport {
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  return {
    format: EXPORT_FORMAT,
    exportedAt: d.exportedAt.toISOString(),
    filter: d.filter,
    project: {
      slug: d.project.slug,
      name: d.project.name,
      url: projectUrl(d),
      status: d.project.status,
      currentRound: d.project.currentRound,
      firstPassCompletedAt: d.project.firstPassCompletedAt,
      figma: { fileKey: d.project.figmaFileKey, fileName: d.project.figmaFileName, url: d.project.figmaUrl },
      device: d.project.device,
    },
    counts: d.counts,
    categories: d.categories.map((c, i) => ({ key: c.key, name: c.name, position: i + 1 })),
    screens: d.screens.map((s) => {
      const { tileCount } = compareLayout({ w: s.imageW, h: s.imageH }, s.buildShot);
      return {
        key: s.key,
        displayName: s.displayName,
        stateLabel: s.stateLabel,
        categoryKey: s.categoryKey,
        step: s.step,
        figmaNodeId: s.figmaNodeId,
        figmaLink: s.figmaLink,
        stepUrl: stepUrl(d, s.key),
        imageUrl: s.imageUrl,
        imageW: s.imageW,
        imageH: s.imageH,
        thumbUrl: s.thumbUrl,
        annotationsUrl: s.annotationsUrl,
        variantKind: s.variantKind,
        reviewed: s.reviewed,
        buildShot: s.buildShot
          ? { url: s.buildShot.url, width: s.buildShot.width, height: s.buildShot.height, round: s.buildShot.round, uploadedBy: s.buildShot.uploadedBy, createdAt: s.buildShot.createdAt }
          : null,
        compareUrls: Array.from({ length: tileCount }, (_, n) => compareUrl(d, s.key, n + 1)),
      };
    }),
    issues: d.issues.map((i) => {
      const screen = screenByKey.get(i.screenKey);
      return {
        number: i.number,
        snagId: snagId(i.number),
        screenKey: i.screenKey,
        target: i.target,
        shape: i.shape,
        x: i.x,
        y: i.y,
        w: i.w,
        h: i.h,
        buildShotUrl: i.target === "build" ? (i.buildShotId && screen?.buildShot?.id === i.buildShotId ? screen.buildShot.url : null) : null,
        severity: i.severity,
        status: i.status,
        source: i.source,
        elementName: i.elementName,
        body: i.body,
        expected: i.expected,
        roundCreated: i.roundCreated,
        lastConfirmedRound: i.lastConfirmedRound,
        jiraKey: i.jiraKey,
        authorName: i.authorName,
        createdAt: i.createdAt,
        updatedAt: i.updatedAt,
        resolvedAt: i.resolvedAt,
        resolvedBy: i.resolvedBy,
        links: { snag: issueUrl(d, i.screenKey, i.number), crop: cropUrl(d, i.number), figma: screen?.figmaLink ?? d.project.figmaUrl },
        replies: i.replies,
      };
    }),
  };
}
