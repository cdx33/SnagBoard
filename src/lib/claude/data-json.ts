import { CLAUDE_EXPORT_FORMAT, type ClaudeExport } from "@shared/claude-export-schema";
import { sharedComponentNotes, sharedNotesUsed, splitShared } from "@shared/design-context";
import { buildExportJson } from "@/lib/exports/json";
import { filterText, projectUrl } from "@/lib/exports/format";
import { activityText } from "./activity";
import { planCards, planFiles } from "./files";
import type { ClaudeCard, ClaudeDataset, ClaudeFile } from "./types";

/** data.json / claude.json — `snag-claude-export@1` (PACKAGE-FORMAT §5). Pure; validated by `claudeExportSchema` in tests. */
export function buildClaudeJson(c: ClaudeDataset, cards: ReadonlyMap<number, ClaudeCard> = planCards(c), files: ClaudeFile[] = planFiles(c, new Map(cards))): ClaudeExport {
  const d = c.data;
  const base = buildExportJson(d);
  const categoryName = new Map(d.categories.map((k) => [k.key, k.name]));
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  const shared = sharedComponentNotes(d.screens);
  const features = new Map(c.featureIndex.map((f) => [f.id, f]));
  const featureNames = new Map(c.featureIndex.map((f) => [f.id, f.name]));
  const screenFiles = new Map<string, string[]>();
  for (const f of files) if (f.kind === "screen" && f.screen) screenFiles.set(f.screen, [...(screenFiles.get(f.screen) ?? []), f.path]);
  const { stats, featureStats } = c;

  return {
    format: CLAUDE_EXPORT_FORMAT,
    asOf: d.exportedAt.toISOString(),
    project: {
      slug: d.project.slug,
      name: d.project.name,
      url: projectUrl(d),
      figmaUrl: d.project.figmaUrl,
      round: d.project.currentRound,
      platforms: d.project.platforms,
      firstPassCompletedAt: d.project.firstPassCompletedAt,
      lastClaudeExportAt: c.lastClaudeExportAt,
    },
    scope: {
      filter: base.filter,
      filterText: filterText(d.filter),
      mode: c.hub ? "hub" : c.live ? "live" : c.options.mode,
      layout: c.options.layout ?? "folders",
      since: c.since,
      cards: c.options.cards,
      screens: c.options.screens,
      note: c.note,
    },
    stats: {
      round: stats.round,
      platforms: stats.platforms,
      screens: stats.screens,
      counts: stats.counts,
      byPlatform: stats.byPlatform,
      bySeverity: stats.bySeverity,
      byType: stats.byType,
      byCategory: stats.byCategory,
      topScreens: stats.topScreens,
      duplicates: stats.duplicates,
      openByPlatformSeverity: stats.openByPlatformSeverity,
      byAssignee: stats.byAssignee,
      byFeature: stats.byFeature.map((r) => ({
        feature: r.featureId ? (features.get(r.featureId)?.key ?? null) : null,
        name: r.featureId ? (features.get(r.featureId)?.name ?? null) : null,
        open: r.open,
      })),
      perRound: stats.perRound,
      featureCoverage: { total: featureStats.total, platforms: featureStats.coverage },
    },
    categories: d.categories.map((k) => ({ key: k.key, name: k.name })),
    screens: base.screens.map((screen) => {
      const { compareUrls, ...s } = screen; // tiles are screen images: cards replace them here (SPEC §9.2)
      void compareUrls;
      const { own, refs } = splitShared(screenByKey.get(s.key)?.designContext, shared);
      return {
        ...s,
        category: categoryName.get(s.categoryKey) ?? null,
        files: screenFiles.get(s.key) ?? [],
        designContext: own,
        sharedNotes: refs.map((r) => r.id),
      };
    }),
    issues: base.issues.map((i) => {
      const card = cards.get(i.number);
      const screen = screenByKey.get(i.screenKey);
      return {
        ...i,
        screenName: screen?.displayName ?? "Unknown screen",
        category: screen ? (categoryName.get(screen.categoryKey) ?? null) : null,
        card: card ? (c.live ? card.url : card.file) : null,
        cardUrl: card?.url ?? "",
        replyCount: i.replies.length,
      };
    }),
    features: base.features,
    activity: c.activity.map((e) => ({
      at: e.at,
      by: e.by,
      type: e.type,
      issue: e.issue,
      screen: e.screenKey,
      platform: e.data?.platform === "ios" || e.data?.platform === "android" ? e.data.platform : null,
      text: activityText(e, featureNames),
      source: e.data?.source === "claude" ? "claude" : "human",
      note: typeof e.data?.note === "string" ? e.data.note : null,
    })),
    activitySince: c.activitySince,
    files: files.map((f) => ({
      path: f.path,
      kind: f.kind,
      ...(f.issue !== undefined ? { issue: f.issue } : {}),
      ...(f.screen !== undefined ? { screen: f.screen } : {}),
      ...(f.platform !== undefined ? { platform: f.platform } : {}),
    })),
    sharedComponentNotes: sharedNotesUsed(shared, base.screens.map((s) => s.key)).map((n) => ({
      id: n.id,
      componentName: n.componentName,
      text: n.text,
      nodeId: n.nodeId,
      screens: n.screenKeys,
    })),
  };
}
