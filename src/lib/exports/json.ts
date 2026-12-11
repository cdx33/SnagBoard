import { figmaNodeUrl } from "@shared/design-context";
import { EXPORT_FORMAT, type SnagExport } from "@shared/export-schema";
import type { Platform } from "@shared/constants";
import { compareLayout } from "./compare";
import { compareUrl, cropUrl, issueUrl, linkPlatform, projectUrl, snagId, stepUrl } from "./format";
import type { ExportDataset, ExportShot } from "./types";

const shotJson = (s: ExportShot | null) =>
  s ? { platform: s.platform, url: s.url, width: s.width, height: s.height, round: s.round, uploadedBy: s.uploadedBy, createdAt: s.createdAt } : null;

/** `export.json` — the `snag-export@9` dump (SPEC §9). */
export function buildExportJson(d: ExportDataset): SnagExport {
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  const perPlatform = <T>(list: readonly Platform[], f: (p: Platform) => T): Partial<Record<Platform, T>> =>
    Object.fromEntries(list.map((p) => [p, f(p)]));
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
      platforms: d.project.platforms,
      firstPassCompletedAt: d.project.firstPassCompletedAt,
      figma: { fileKey: d.project.figmaFileKey, fileName: d.project.figmaFileName, url: d.project.figmaUrl },
      device: d.project.device,
    },
    counts: d.counts,
    categories: d.categories.map((c, i) => ({ key: c.key, name: c.name, position: i + 1 })),
    screens: d.screens.map((s) => ({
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
      buildShots: { ios: shotJson(s.buildShots.ios), android: shotJson(s.buildShots.android) },
      compareUrls: perPlatform(d.project.platforms, (p) => {
        const { tileCount } = compareLayout({ w: s.imageW, h: s.imageH }, s.buildShots[p]);
        return Array.from({ length: tileCount }, (_, n) => compareUrl(d, s.key, n + 1, p));
      }),
    })),
    issues: d.issues.map((i) => {
      const screen = screenByKey.get(i.screenKey);
      const current = i.buildPlatform ? (screen?.buildShots[i.buildPlatform] ?? null) : null;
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
        buildShotUrl: i.target === "build" && current && current.id === i.buildShotId ? current.url : null,
        buildPlatform: i.buildPlatform,
        severity: i.severity,
        status: i.status,
        platforms: i.platforms.map((p) => ({
          platform: p.platform,
          status: p.status,
          resolvedAt: p.resolvedAt,
          resolvedBy: p.resolvedBy,
          lastConfirmedRound: p.lastConfirmedRound,
          place: p.place ? { x: p.place.x, y: p.place.y, w: p.place.w, h: p.place.h } : null,
        })),
        source: i.source,
        elementName: i.elementName,
        body: i.body,
        expected: i.expected,
        expectedConfirmed: i.expectedConfirmed,
        expectedSpecs: i.expectedSpecs,
        autoData: i.autoData,
        element: i.element,
        visualFacts: i.visualFacts,
        type: i.type,
        feature: i.feature,
        duplicateOf: i.duplicateOf,
        duplicates: i.duplicates,
        roundCreated: i.roundCreated,
        jiraKey: i.jiraKey,
        proposalUrl: i.proposalUrl,
        assignee: i.assignee,
        lastSentAt: i.lastSentAt,
        lastSentTo: i.lastSentTo,
        authorName: i.authorName,
        createdAt: i.createdAt,
        updatedAt: i.updatedAt,
        links: {
          snag: issueUrl(d, i.screenKey, i.number, linkPlatform(d, i)),
          figma: screen?.figmaLink ?? d.project.figmaUrl,
          figmaNode: i.element?.nodeId ? figmaNodeUrl(d.project.figmaFileKey, i.element.nodeId) : null,
          crop: perPlatform(
            i.platforms.map((p) => p.platform),
            (p) => cropUrl(d, i.number, p),
          ),
        },
        replies: i.replies,
      };
    }),
    features: d.features.map((f) => ({
      key: f.key,
      name: f.name,
      kind: f.kind,
      vendor: f.vendor,
      platforms: perPlatform(d.project.platforms, (p) => {
        const on = f.platforms[p];
        return { status: on?.status ?? "not_checked", statesChecked: on?.statesChecked.length ?? 0, statesTotal: f.statesToCheck.length, checked: on?.statesChecked ?? [] };
      }),
      statesToCheck: f.statesToCheck,
      screens: f.screens,
      openIssues: f.openIssues,
      assignee: f.assignee,
      notes: f.notes,
    })),
    hiddenScreens: (d.hiddenScreens ?? []).map((h) => ({ ...h, stepUrl: stepUrl(d, h.key) })),
  };
}
