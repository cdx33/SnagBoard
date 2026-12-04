import "server-only";
import { and, asc, inArray, isNull } from "drizzle-orm";
import { annotationsSchema, type Annotations } from "@shared/package-schema";
import { figmaFrameUrl } from "@/lib/step/types";
import { sortExportIssues } from "@/lib/exports/format";
import { expectedSpecs } from "@/lib/exports/specs";
import type { ExportCounts, ExportDataset, ExportFilter, ExportIssue, ExportReply, ExportScreen } from "@/lib/exports/types";
import { getDb } from "../db";
import { replies, type Project } from "../db/schema";
import { listIssues } from "../services/issues";
import { listStepScreens } from "../services/steps";
import { computeStats, loadStatsRows } from "../stats";
import { toListQuery } from "./query";

/** Loads everything an export is rendered from (SPEC §9). */

const ANNOTATION_TIMEOUT_MS = 10_000;
const ANNOTATION_CONCURRENCY = 6;

async function fetchAnnotations(url: string): Promise<Annotations | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ANNOTATION_TIMEOUT_MS) });
    if (!res.ok) return null;
    const parsed = annotationsSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function loadExportData(
  project: Project,
  filter: ExportFilter & { screen?: string },
  opts: { appUrl: string; specs: boolean },
): Promise<ExportDataset> {
  const [rows, stepScreens, issueList] = await Promise.all([
    loadStatsRows(project),
    listStepScreens(project.id),
    filter.status.length === 0 ? Promise.resolve([]) : listIssues(project, toListQuery(filter)),
  ]);
  const stats = computeStats({
    round: project.currentRound,
    categories: rows.categories,
    screens: rows.screens,
    issues: rows.issues,
    resolvedThisRoundIds: rows.resolvedThisRoundIds,
  });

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
    reviewed: s.reviewedAt !== null,
    buildShot: s.buildShot,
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
    for (let n = 0; n < keys.length; n += ANNOTATION_CONCURRENCY) {
      await Promise.all(
        keys.slice(n, n + ANNOTATION_CONCURRENCY).map(async (key) => {
          const url = screenByKey.get(key)?.annotationsUrl;
          annotations.set(key, url ? await fetchAnnotations(url) : null);
        }),
      );
    }
  }

  const issues: ExportIssue[] = sorted.map((dto) => {
    const { id, version, replyCount, ...i } = dto; // the export has no row ids, versions or reply counts
    void version;
    void replyCount;
    const screen = screenByKey.get(i.screenKey);
    const shot = i.target === "build" ? (screen?.buildShot?.id === i.buildShotId ? screen.buildShot : null) : null;
    return {
      ...i,
      replies: repliesByIssue.get(id) ?? [],
      expected: opts.specs && (i.target === "design" || shot) ? expectedSpecs(i, annotations.get(i.screenKey) ?? null, shot) : null,
    };
  });

  const counts: ExportCounts = { ...stats.counts, bySeverity: stats.bySeverity };
  return {
    exportedAt: new Date(),
    appUrl: opts.appUrl,
    filter: { status: filter.status, severity: filter.severity, category: filter.category, round: filter.round, source: filter.source, hasJira: filter.hasJira },
    project: {
      slug: project.slug,
      name: project.name,
      status: project.status,
      currentRound: project.currentRound,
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
  };
}
