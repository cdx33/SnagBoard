import "server-only";
import { and, asc, inArray, isNull } from "drizzle-orm";
import type { Platform } from "@shared/constants";
import type { Annotations } from "@shared/package-schema";
import { figmaFrameUrl } from "@/lib/step/types";
import { sortExportIssues } from "@/lib/exports/format";
import { expectedSpecs } from "@/lib/exports/specs";
import { specLine } from "@shared/expected-specs";
import { factsLine } from "@shared/visual-facts";
import type {
  ExportCounts,
  ExportDataset,
  ExportFeature,
  ExportFeatureRef,
  ExportFilter,
  ExportIssue,
  ExportReply,
  ExportScreen,
} from "@/lib/exports/types";
import { checkedStates, compareFeatures, statusOn } from "@shared/features";
import type { ProjectFeaturesData } from "@/lib/features/types";
import { fetchManyAnnotations } from "../annotations";
import { getDb } from "../db";
import { replies, type Project } from "../db/schema";
import { listProjectFeatures } from "../services/features";
import { listIssues } from "../services/issues";
import { listStepScreens, loadDesignContexts, orderedPlatforms } from "../services/steps";
import { loadStatsRows, statsFromRows } from "../stats";
import { toListQuery } from "./query";

/** Loads everything an export is rendered from (SPEC §9). */


export async function loadExportData(
  project: Project,
  filter: ExportFilter & { screen?: string },
  /**
   * `skip`: issue numbers to leave out (Send to… "only new or changed"); `only`: keep just these (Export for Claude
   * "changes since"); `preloaded`: stats rows / features the caller already has.
   */
  opts: {
    appUrl: string;
    specs: boolean;
    skip?: ReadonlySet<number> | null;
    only?: ReadonlySet<number> | null;
    preloaded?: { rows: Awaited<ReturnType<typeof loadStatsRows>>; features: ProjectFeaturesData };
  },
): Promise<ExportDataset> {
  const [rows, stepScreens, contexts, listed, featureData] = await Promise.all([
    opts.preloaded?.rows ?? loadStatsRows(project),
    listStepScreens(project.id),
    loadDesignContexts(project.id),
    filter.status.length === 0 || opts.only?.size === 0 ? Promise.resolve([]) : listIssues(project, toListQuery(filter)),
    opts.preloaded?.features ?? listProjectFeatures(project),
  ]);
  const { skip, only } = opts;
  const issueList = listed.filter((i) => !skip?.has(i.number) && (!only || only.has(i.number)));
  const stats = statsFromRows(project, rows, filter.platform);

  const catKey = new Map(rows.categories.map((c) => [c.id, c.key]));
  const screens: ExportScreen[] = stepScreens.map((s, i) => ({
    key: s.key,
    displayName: s.displayName,
    stateLabel: s.stateLabel,
    categoryKey: catKey.get(s.categoryId) ?? "",
    step: i + 1,
    figmaNodeId: s.figmaNodeId,
    figmaLink: figmaFrameUrl(project.figmaFileKey, s.figmaNodeId),
    frameW: s.frameW,
    frameH: s.frameH,
    imageUrl: s.imageUrl,
    imageW: s.imageW,
    imageH: s.imageH,
    thumbUrl: s.thumbUrl,
    annotationsUrl: s.annotationsUrl,
    variantKind: s.variantKind,
    reviewed: { ios: s.reviewed.ios !== null, android: s.reviewed.android !== null },
    buildShots: s.buildShots,
    designContext: contexts.get(s.key) ?? null,
  }));
  const screenByKey = new Map(screens.map((s) => [s.key, s]));
  const sorted = sortExportIssues(issueList, screens, rows.categories);

  const repliesByIssue = new Map<string, ExportReply[]>();
  if (sorted.length > 0) {
    const list = await getDb()
      .select()
      .from(replies)
      .where(and(inArray(replies.issueId, sorted.map((i) => i.id)), isNull(replies.deletedAt)))
      .orderBy(asc(replies.createdAt));
    for (const r of list) {
      repliesByIssue.set(r.issueId, [...(repliesByIssue.get(r.issueId) ?? []), { authorName: r.authorName, body: r.body, createdAt: r.createdAt.toISOString() }]);
    }
  }

  // "Expected (design specs)" needs the annotations of the screens that have issues.
  const annotations = new Map<string, Annotations | null>();
  if (opts.specs) {
    const keys = [...new Set(sorted.map((i) => i.screenKey))];
    const got = await fetchManyAnnotations(keys.map((key) => screenByKey.get(key)?.annotationsUrl ?? null));
    keys.forEach((key, n) => annotations.set(key, got[n] ?? null));
  }

  const featureRefs = new Map<string, ExportFeatureRef>(
    [...featureData.features, ...featureData.options].map((f) => [f.id, { key: f.key, name: f.name, kind: f.kind }]),
  );
  const issues: ExportIssue[] = sorted.map((dto) => {
    // The export has no row ids, versions, reply counts or B13 UI-only fields (snag-export@6 stays as it is).
    const { id, version, replyCount, featureId, severityConfirmed, progress, ...i } = dto;
    void version;
    void replyCount;
    void severityConfirmed;
    void progress;
    const screen = screenByKey.get(i.screenKey);
    const current = i.buildPlatform ? (screen?.buildShots[i.buildPlatform] ?? null) : null;
    const shot = i.target === "build" ? (current?.id === i.buildShotId ? current : null) : null;
    return {
      ...i,
      feature: featureId ? (featureRefs.get(featureId) ?? null) : null,
      replies: repliesByIssue.get(id) ?? [],
      // Stored at creation (B10); older issues: the text layer under the pin, from the annotations.
      expected: i.expectedSpecs
        ? specLine(i.expectedSpecs)
        : opts.specs && (i.target === "design" || shot)
          ? expectedSpecs(i, annotations.get(i.screenKey) ?? null, shot)
          : null,
      measured: factsLine(i.visualFacts),
    };
  });

  const counts: ExportCounts = { ...stats.counts, bySeverity: stats.bySeverity, byPlatform: stats.byPlatform };
  return {
    exportedAt: new Date(),
    appUrl: opts.appUrl,
    filter: {
      status: filter.status,
      severity: filter.severity,
      type: filter.type,
      category: filter.category,
      round: filter.round,
      source: filter.source,
      hasJira: filter.hasJira,
      platform: filter.platform,
      assignee: filter.assignee,
      feature: filter.feature,
      numbers: filter.numbers,
    },
    project: {
      slug: project.slug,
      name: project.name,
      status: project.status,
      currentRound: project.currentRound,
      platforms: orderedPlatforms(project.platforms),
      firstPassCompletedAt: project.firstPassCompletedAt?.toISOString() ?? null,
      figmaUrl: project.figmaUrl,
      figmaFileKey: project.figmaFileKey,
      figmaFileName: project.figmaFileName,
      device: project.device,
    },
    counts,
    categories: rows.categories.filter((c) => screens.some((s) => s.categoryKey === c.key)).map((c) => ({ key: c.key, name: c.name })),
    screens,
    issues,
    features: exportFeatures(featureData, orderedPlatforms(project.platforms)),
  };
}

/** Project features for exports (SPEC §9): kind order, then name; platforms = the enabled ones. */
export function exportFeatures(data: ProjectFeaturesData, platforms: readonly Platform[]): ExportFeature[] {
  return [...data.features].sort(compareFeatures).map((f) => {
    const screens: string[] = [];
    for (const o of data.occurrences) if (o.featureId === f.id && !screens.includes(o.screenKey)) screens.push(o.screenKey);
    return {
      key: f.key,
      name: f.name,
      kind: f.kind,
      vendor: f.vendor,
      statesToCheck: f.statesToCheck,
      platforms: Object.fromEntries(
        platforms.map((p) => [p, { status: statusOn(f.platformState, p), statesChecked: checkedStates(f.statesToCheck, f.platformState, p) }]),
      ),
      screens,
      openIssues: data.issues.filter((i) => i.featureId === f.id && i.status === "open").map((i) => i.number),
      assignee: f.assignee,
      notes: f.notes,
    };
  });
}

/** What `features.md` and the feature-checklist template need (PACKAGE-FORMAT §2.3) — no issue loading. */
export async function loadFeaturesExport(
  project: Project,
  appUrl: string,
): Promise<Pick<ExportDataset, "project" | "exportedAt" | "appUrl" | "screens" | "features">> {
  const [stepScreens, contexts, featureData] = await Promise.all([listStepScreens(project.id), loadDesignContexts(project.id), listProjectFeatures(project)]);
  const platforms = orderedPlatforms(project.platforms);
  return {
    exportedAt: new Date(),
    appUrl,
    project: {
      slug: project.slug,
      name: project.name,
      status: project.status,
      currentRound: project.currentRound,
      platforms,
      firstPassCompletedAt: project.firstPassCompletedAt?.toISOString() ?? null,
      figmaUrl: project.figmaUrl,
      figmaFileKey: project.figmaFileKey,
      figmaFileName: project.figmaFileName,
      device: project.device,
    },
    screens: stepScreens.map((s, i) => ({
      key: s.key,
      displayName: s.displayName,
      stateLabel: s.stateLabel,
      categoryKey: "",
      step: i + 1,
      figmaNodeId: s.figmaNodeId,
      figmaLink: figmaFrameUrl(project.figmaFileKey, s.figmaNodeId),
      frameW: s.frameW,
      frameH: s.frameH,
      imageUrl: s.imageUrl,
      imageW: s.imageW,
      imageH: s.imageH,
      thumbUrl: s.thumbUrl,
      annotationsUrl: s.annotationsUrl,
      variantKind: s.variantKind,
      reviewed: { ios: s.reviewed.ios !== null, android: s.reviewed.android !== null },
      buildShots: s.buildShots,
      designContext: contexts.get(s.key) ?? null,
    })),
    features: exportFeatures(featureData, platforms),
  };
}
