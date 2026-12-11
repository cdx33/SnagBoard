import { CHANGES_FORMAT } from "@shared/changes-schema";
import { ISSUE_TYPE_LABEL, PLATFORM_LABEL, SEVERITIES, type Platform } from "@shared/constants";
import {
  figmaNodeUrl,
  groupBySource,
  itemLabel,
  placeLine,
  sharedComponentNotes,
  SOURCE_TITLES,
  splitShared,
  type DesignContext,
  type SharedNote,
} from "@shared/design-context";
import { FEATURE_KIND_LABEL, type CatalogueFeature } from "@shared/features";
import { SUGGESTIONS_FORMAT } from "@shared/suggestions-schema";
import { activityLine } from "@/lib/claude/activity";
import { buildClaudeJson } from "@/lib/claude/data-json";
import { cardPlatform, cardUrl, planCards } from "@/lib/claude/files";
import { fullBlock } from "@/lib/claude/issues-md";
import { HEADLINE_ROWS, renderOverview } from "@/lib/claude/overview";
import { dataDictionary } from "@/lib/claude/readme";
import type { ClaudeActivity, ClaudeDataset } from "@/lib/claude/types";
import { renderFeatures } from "@/lib/exports/features";
import { renderTaskData, taskBlocks, TASKS_FORMAT } from "@/lib/exports/tasks";
import { filterText, hiddenScreensSection, issueUrl, linkPlatform, projectUrl, snagId, STATUS_WORD, stepUrl, utcStamp } from "@/lib/exports/format";
import type { ExportDataset, ExportIssue, ExportScreen } from "@/lib/exports/types";
import { firstLine } from "@/lib/issues/rules";
import type { TimelineStep } from "@/lib/issues/timeline";
import type { JourneyPayload } from "@/lib/journey/types";
import { SCREEN_STATUS_LABEL, screenStatus } from "@/lib/step/screen-status";
import { HUB_GLOSSARY } from "./glossary";
import { hubHeader, hubJson, hubUrl, markdown, pageFooter, paginate, redactSecrets, type HubBase, type HubJson, type HubPageId } from "./format";

/** The Claude hub pages (SPEC §9.3, PACKAGE-FORMAT §7). Pure: every input is loaded by src/server/hub. Data only. */

export interface HubPage {
  md: string;
  json: HubJson<unknown>;
}

const page = (b: HubBase, id: HubPageId, lines: readonly string[], data: unknown): HubPage => ({ md: markdown(lines), json: hubJson(b, id, data) });

const screenLabel = (s: Pick<ExportScreen, "displayName" | "stateLabel"> | undefined) => (s ? `${s.displayName}${s.stateLabel ? ` (${s.stateLabel})` : ""}` : "Unknown screen");

// ---------- index ----------

export interface IndexInput {
  base: HubBase;
  c: Pick<ClaudeDataset, "stats" | "featureStats"> & { data: Pick<ExportDataset, "appUrl" | "project" | "hiddenScreens"> };
  journey: JourneyPayload;
  firstPassCompletedAt: string | null;
}

/** The page map: what each page holds and when to fetch it. */
export function hubPages(b: HubBase): { page: string; use: string; url: string }[] {
  return [
    { page: "Overview", use: "Numbers: open / resolved per platform, severity, type, category, round, assignee, feature", url: hubUrl(b, "overview") },
    { page: "Issues", use: "One line per issue; filter with platform, severity, status, type, feature, category, round, screen, assignee, hasJira, since", url: hubUrl(b, "issues") },
    { page: "Issue", use: "Everything about one issue: description, specs, measured colours/sizes, replies, timeline, card URL", url: hubUrl(b, "issue/<n>") },
    { page: "Tasks", use: "Fix with Venn proposal tasks (data only), grouped by screen; same filters as Issues", url: hubUrl(b, "tasks") },
    { page: "Task", use: "One issue as a developer task: Summary, Where, Reported, Expected, Measured, Acceptance criteria", url: hubUrl(b, "task/<n>") },
    { page: "Screen", use: "One screen: review status and build shots per platform, every issue on it", url: hubUrl(b, "screen/<screen key>") },
    { page: "Shared notes", use: "Component descriptions shared by several screens, once (screen pages link here)", url: hubUrl(b, "notes") },
    { page: "Activity", use: "What happened, newest first; since=<yyyy-mm-dd> or since=round-N (default: last 7 days)", url: hubUrl(b, "activity") },
    { page: "Features", use: "Feature checklist: status per feature and platform, states checked, open issues", url: hubUrl(b, "features") },
    { page: "Rounds", use: "Per round: started, opened, resolved, persisting; re-check progress this round", url: hubUrl(b, "rounds") },
    { page: "Rules", use: "What each field and status means", url: hubUrl(b, "guide/rules") },
    { page: "Glossary", use: "Snagboard terms", url: hubUrl(b, "guide/glossary") },
    { page: "Formats", use: `${CHANGES_FORMAT} and ${SUGGESTIONS_FORMAT}, with examples`, url: hubUrl(b, "guide/formats") },
    { page: "Catalogue", use: "The team's feature catalogue (names, kinds, states to check)", url: hubUrl(b, "guide/catalogue") },
    { page: "Data (JSON)", use: "Every open issue and the numbers as one JSON file", url: `${b.appUrl}/c/${b.key}/data.json` },
  ];
}

/** Ready-made issues.md URLs (Claude can only open URLs it has seen). */
export function quickFilters(b: HubBase, c: Pick<ClaudeDataset, "stats">): { label: string; url: string }[] {
  const out: { label: string; url: string }[] = [
    { label: "All open issues", url: hubUrl(b, "issues") },
    { label: "Open P1", url: hubUrl(b, "issues", { severity: "P1" }) },
    { label: "Open P1 + P2", url: hubUrl(b, "issues", { severity: "P1,P2" }) },
  ];
  if (b.project.platforms.length > 1) {
    for (const p of b.project.platforms) {
      out.push({ label: `Open on ${PLATFORM_LABEL[p]}`, url: hubUrl(b, "issues", { platform: p }) });
      out.push({ label: `Open P1 on ${PLATFORM_LABEL[p]}`, url: hubUrl(b, "issues", { platform: p, severity: "P1" }) });
    }
  }
  out.push(
    { label: "Open without a Jira key", url: hubUrl(b, "issues", { hasJira: "false" }) },
    { label: "Open with a Jira key", url: hubUrl(b, "issues", { hasJira: "true" }) },
    { label: `Created in round ${b.project.round} (any status)`, url: hubUrl(b, "issues", { round: b.project.round, status: "all" }) },
    { label: "Resolved", url: hubUrl(b, "issues", { status: "resolved" }) },
    { label: "Won't fix", url: hubUrl(b, "issues", { status: "wont_fix" }) },
    { label: "Every issue (any status)", url: hubUrl(b, "issues", { status: "all" }) },
    { label: "Changed in the last 7 days (any status)", url: hubUrl(b, "issues", { status: "all", since: new Date(b.asOf.getTime() - 7 * 864e5).toISOString().slice(0, 10) }) },
  );
  if (b.project.round > 1) out.push({ label: `Changed since round ${b.project.round} started (any status)`, url: hubUrl(b, "issues", { status: "all", since: `round-${b.project.round}` }) });
  out.push({ label: "Activity, last 7 days", url: hubUrl(b, "activity") });
  if (b.project.round > 1) out.push({ label: `Activity since round ${b.project.round} started`, url: hubUrl(b, "activity", { since: `round-${b.project.round}` }) });
  for (const k of c.stats.byCategory.filter((x) => x.open > 0)) out.push({ label: `Open in ${k.name}`, url: hubUrl(b, "issues", { category: k.key }) });
  return out;
}

export function renderIndex(x: IndexInput): HubPage {
  const { base: b, c, journey } = x;
  const s = c.stats;
  const platforms = s.platforms;
  const stage = journey.journey.stages.find((st) => st.id === journey.journey.current);
  const reviewed = platforms.map((p) => `${PLATFORM_LABEL[p]} ${s.screens.reviewed[p] ?? 0}`).join(" · ");
  const lines = [
    ...hubHeader(b, "index", "Claude hub"),
    "Read-only pages about one design-vs-build snagging project in Snagboard. Every number comes from the same code as the dashboard. Data only.",
    "",
    "## Snapshot",
    `- Project: ${projectUrl(c.data)}`,
    `- Figma: ${b.project.figmaUrl}`,
    `- Round: ${b.project.round} · Platforms: ${b.project.platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}`,
    `- Screens: ${s.screens.total} (reviewed: ${reviewed})`,
    `- First pass: ${x.firstPassCompletedAt ? `done ${x.firstPassCompletedAt.slice(0, 10)}` : "not done yet"}`,
    `- Journey: stage ${journey.journey.index} of ${journey.journey.stages.length} — ${stage?.title ?? journey.journey.current}${journey.journey.ready ? " (ready for sign-off)" : ""}`,
    `- Next step: ${journey.next.sentence}`,
    `- Features: ${c.featureStats.total}${platforms.map((p) => ` · ${PLATFORM_LABEL[p]} ${c.featureStats.coverage[p]?.checked ?? 0} checked`).join("")}`,
    `- Duplicates (left out of every number): ${s.duplicates}`,
    "",
    "## Headline numbers",
    "",
    `| | All${platforms.length > 1 ? platforms.map((p) => ` | ${PLATFORM_LABEL[p]}`).join("") : ""} |`,
    `| --- | ---:${platforms.length > 1 ? platforms.map(() => " | ---:").join("") : ""} |`,
    ...HEADLINE_ROWS.filter(([k]) => k !== "suggested").map(
      ([k, label]) => `| ${label} | ${s.counts[k]}${platforms.length > 1 ? platforms.map((p) => ` | ${s.byPlatform[p]?.[k] ?? 0}`).join("") : ""} |`,
    ),
    `| Open P1 / P2 / P3 | ${SEVERITIES.map((v) => s.bySeverity[v]).join(" / ")}${platforms.length > 1 ? platforms.map((p) => ` | ${SEVERITIES.map((v) => s.openByPlatformSeverity[p]?.[v] ?? 0).join(" / ")}`).join("") : ""} |`,
    "",
    ...hiddenScreensSection(c.data),
    "## Pages",
    "",
    "| Page | Use when… | URL |",
    "| --- | --- | --- |",
    ...hubPages(b).map((p) => `| ${p.page} | ${p.use} | ${p.url} |`),
    "",
    "Every page also exists as JSON: replace `.md` with `.json`.",
    "",
    "## Quick filters",
    "",
    ...quickFilters(b, c).map((q) => `- ${q.label}: ${q.url}`),
  ];
  if (s.topScreens.length > 0) {
    lines.push("", "## Screens with the most open issues", "");
    for (const t of s.topScreens) lines.push(`- ${screenLabel(t)}: ${t.open} open · ${hubUrl(b, `screen/${t.key}`)}`);
  }
  return page(b, "index", lines, {
    snapshot: {
      url: projectUrl(c.data),
      figmaUrl: b.project.figmaUrl,
      round: b.project.round,
      platforms: b.project.platforms,
      screens: s.screens,
      firstPassCompletedAt: x.firstPassCompletedAt,
      journey: { stage: journey.journey.current, title: stage?.title ?? null, index: journey.journey.index, of: journey.journey.stages.length, ready: journey.journey.ready },
      next: journey.next.sentence,
      features: c.featureStats.total,
      duplicates: s.duplicates,
    },
    headline: { all: s.counts, byPlatform: s.byPlatform, bySeverity: s.bySeverity, openByPlatformSeverity: s.openByPlatformSeverity },
    pages: hubPages(b),
    quickFilters: quickFilters(b, c),
    topScreens: s.topScreens.map((t) => ({ ...t, url: hubUrl(b, `screen/${t.key}`) })),
    hiddenScreens: (c.data.hiddenScreens ?? []).map((h) => ({ ...h, stepUrl: stepUrl(c.data, h.key) })),
  });
}

// ---------- overview ----------

export function renderOverviewPage(b: HubBase, c: ClaudeDataset): HubPage {
  return page(b, "overview", [...hubHeader(b, "overview", "Overview"), renderOverview(c, { heading: false })], buildClaudeJson(c, planCards(c), []).stats);
}

// ---------- issues ----------

/** `- SNAG-12 · P2 · iOS open · Android resolved · PDP › Price — wrong colour · Colour · GWP · @Ben · ABC-123 · <url>` */
export function issueLine(b: HubBase, i: ExportIssue, screen: Pick<ExportScreen, "displayName" | "stateLabel"> | undefined): string {
  const parts = [
    snagId(i.number),
    i.severity,
    i.platforms.map((p) => `${PLATFORM_LABEL[p.platform]} ${STATUS_WORD[p.status]}`).join(" · "),
    `${screenLabel(screen)} › ${i.elementName} — ${firstLine(i.body, 80)}`,
    i.type ? ISSUE_TYPE_LABEL[i.type] : null,
    i.feature ? i.feature.name : null,
    i.assignee ? `@${i.assignee}` : null,
    i.jiraKey,
    i.proposalUrl ? `proposal ${i.proposalUrl}` : null,
    i.duplicateOf !== null ? `duplicate of ${snagId(i.duplicateOf)}` : null,
    hubUrl(b, `issue/${i.number}`),
  ];
  return `- ${parts.filter((p): p is string => Boolean(p)).join(" · ")}`;
}

export interface IssuesPageInput {
  base: HubBase;
  c: Pick<ClaudeDataset, "data">;
  /** The query as given (without `page`), for the page URLs. */
  params: Record<string, string>;
  since: { label: string } | null;
  page: number;
}

export function renderIssuesPage(x: IssuesPageInput): HubPage {
  const { base: b, c } = x;
  const d = c.data;
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  const categoryName = new Map(d.categories.map((k) => [k.key, k.name]));
  const blocks: string[] = [];
  let category: string | null = null;
  for (const i of d.issues) {
    const cat = screenByKey.get(i.screenKey)?.categoryKey ?? "";
    if (cat !== category) {
      category = cat;
      blocks.push(`${blocks.length > 0 ? "\n" : ""}## ${categoryName.get(cat) ?? "Other"}\n`);
    }
    blocks.push(issueLine(b, i, screenByKey.get(i.screenKey)));
  }
  const pages = paginate(blocks);
  const n = Math.min(Math.max(1, x.page), pages.length);
  const footer = pageFooter(n, pages.length, (p) => hubUrl(b, "issues", { ...x.params, page: p > 1 ? p : null }));
  const scope = `Filter: ${filterText(d.filter)}${x.since ? ` · Changed since ${x.since.label}` : ""}`;
  const lines = [
    ...hubHeader(b, "issues", "Issues", [scope, `Issues: ${d.issues.length} · Page ${n} of ${pages.length} · Order: category, screen, number`]),
    ...(d.issues.length === 0 ? ["No issues match this filter."] : pages[n - 1]!),
    ...(pages.length > 1 ? footer.lines : []),
  ];
  const onPage = new Set(pages[n - 1]!.filter((l) => l.startsWith("- SNAG-")).map((l) => Number(/^- SNAG-(\d+)/.exec(l)![1])));
  return page(b, "issues", lines, {
    filter: { ...d.filter, since: x.since?.label ?? null },
    page: n,
    pages: pages.length,
    total: d.issues.length,
    issues: d.issues
      .filter((i) => onPage.has(i.number))
      .map((i) => ({
        number: i.number,
        title: `${i.elementName} — ${firstLine(i.body, 80)}`,
        severity: i.severity,
        platforms: i.platforms.map((p) => ({ platform: p.platform, status: p.status })),
        screen: i.screenKey,
        screenName: screenLabel(screenByKey.get(i.screenKey)),
        type: i.type,
        feature: i.feature?.key ?? null,
        assignee: i.assignee,
        jiraKey: i.jiraKey,
        proposalUrl: i.proposalUrl,
        duplicateOf: i.duplicateOf,
        url: hubUrl(b, `issue/${i.number}`),
        cardUrl: cardUrl(d, i.number, cardPlatform(d, i)),
      })),
    prev: footer.prev,
    next: footer.next,
  });
}

// ---------- tasks ----------

/** `tasks.md` (B17, B19): `snag-tasks@8` data-only Fix with Venn proposal tasks for the filtered issues, grouped by screen, paged. */
export function renderTasksPage(x: IssuesPageInput): HubPage {
  const { base: b, c } = x;
  const d = c.data;
  const opts = { hubIssueUrl: (n: number) => hubUrl(b, `issue/${n}`) };
  const blocks = taskBlocks(d, opts);
  const pages = paginate(blocks.map((t) => t.text));
  const n = Math.min(Math.max(1, x.page), pages.length);
  const footer = pageFooter(n, pages.length, (p) => hubUrl(b, "tasks", { ...x.params, page: p > 1 ? p : null }));
  const scope = `Filter: ${filterText(d.filter)}${x.since ? ` · Changed since ${x.since.label}` : ""}`;
  const lines = [
    ...hubHeader(b, "tasks", "Tasks", [
      scope,
      `Tasks: ${d.issues.length} · Page ${n} of ${pages.length} · Format: ${TASKS_FORMAT} (data only) · Order: screen, number`,
    ]),
    ...(d.issues.length === 0 ? ["No issues match this filter."] : pages[n - 1]!.flatMap((t, k) => (k > 0 ? ["", t] : [t]))),
    ...(pages.length > 1 ? footer.lines : []),
  ];
  const onPage = new Set(pages[n - 1]!);
  return page(b, "tasks", lines, {
    format: TASKS_FORMAT,
    filter: { ...d.filter, since: x.since?.label ?? null },
    page: n,
    pages: pages.length,
    total: d.issues.length,
    tasks: blocks.filter((t) => t.number !== null && onPage.has(t.text)).map((t) => ({ number: t.number, markdown: t.text, url: hubUrl(b, `task/${t.number}`) })),
    prev: footer.prev,
    next: footer.next,
  });
}

/** `task/<n>.md` (B17): one data-only task. */
export function renderTaskPage(b: HubBase, c: Pick<ClaudeDataset, "data">): HubPage {
  const d = c.data;
  const i = d.issues[0]!;
  const body = renderTaskData(d, i, 2, { hubIssueUrl: (n) => hubUrl(b, `issue/${n}`) });
  const lines = [...hubHeader(b, "task", `${snagId(i.number)} task`, [`Format: ${TASKS_FORMAT} (data only)`]), ...body];
  return page(b, "task", lines, { format: TASKS_FORMAT, number: i.number, markdown: body.join("\n"), issueUrl: hubUrl(b, `issue/${i.number}`) });
}

// ---------- issue ----------

/**
 * `## Design notes` (screen page) / `## Screen design notes` (issue page): the screen's own notes grouped, each with its
 * Figma node link, then links to the shared component notes it uses (listed once on `notes.md`).
 */
function designNotesSection(b: HubBase, title: string, ctx: DesignContext | null | undefined, fileKey: string, shared: readonly SharedNote[]): string[] {
  const lines = ["", `## ${title}`, ""];
  const { own, refs } = splitShared(ctx, shared);
  const groups = groupBySource(own);
  if (groups.length === 0 && refs.length === 0) return [...lines, "No design notes for this screen."];
  const place = placeLine(own);
  if (place) lines.push(`- ${place}`, "");
  for (const g of groups) {
    lines.push(`### ${SOURCE_TITLES[g.source]}`, "");
    for (const item of g.items) {
      const text = item.text.replace(/\s*\n+\s*/g, " / ");
      lines.push(`- ${itemLabel(item)}: ${text}${item.nodeId ? ` · [Figma](${figmaNodeUrl(fileKey, item.nodeId)})` : ""}`);
    }
    lines.push("");
  }
  if (refs.length) {
    lines.push("### Shared component notes", "");
    for (const n of refs) lines.push(`- ${sharedNoteHead(n)} · ${hubUrl(b, "notes")}`);
    lines.push("");
  }
  return lines.slice(0, -1);
}

/** `S1 · Product Grid Cell / SuperGrid · 43 screens` */
function sharedNoteHead(n: SharedNote): string {
  return [n.id, n.componentName, `${n.screenKeys.length} screens`].filter(Boolean).join(" · ");
}

/** JSON of a screen's shared notes (screen / issue pages). */
const sharedJson = (refs: readonly SharedNote[]) => refs.map((n) => ({ id: n.id, componentName: n.componentName, text: n.text, nodeId: n.nodeId, screens: n.screenKeys.length }));

export function renderIssuePage(b: HubBase, c: ClaudeDataset, timeline: readonly TimelineStep[]): HubPage {
  const i = c.data.issues[0]!;
  const d = c.data;
  const cards = planCards(c);
  const screen = d.screens.find((s) => s.key === i.screenKey);
  const lines = [...hubHeader(b, "issue", snagId(i.number)), ...fullBlock(c, i, cards.get(i.number))];
  lines.push("", "## Replies", "");
  if (i.replies.length === 0) lines.push("No replies.");
  for (const r of i.replies) lines.push(`- ${utcStamp(new Date(r.createdAt)).replace(" UTC", "")} · ${r.authorName}: ${r.body.replace(/\s*\n\s*/g, " / ")}`);
  lines.push("", "## Timeline", "");
  if (timeline.length === 0) lines.push("No steps recorded.");
  for (const t of timeline) lines.push(`- ${utcStamp(new Date(t.at)).replace(" UTC", "")} · round ${t.round}${t.by ? ` · ${t.by}` : ""} · ${t.text}`);
  lines.push("", "## Links", "", `- Snagboard: ${issueUrl(d, i.screenKey, i.number, linkPlatform(d, i))}`);
  if (i.element?.nodeId) lines.push(`- Figma node (${i.element.name}): ${figmaNodeUrl(d.project.figmaFileKey, i.element.nodeId)}`);
  if (screen) lines.push(`- Figma frame: ${screen.figmaLink}`, `- Screen page: ${hubUrl(b, `screen/${screen.key}`)}`);
  for (const p of i.platforms) lines.push(`- Card (${PLATFORM_LABEL[p.platform]}): ${cardUrl(d, i.number, p.platform)}`);
  const shared = sharedComponentNotes(d.screens);
  const { own, refs } = splitShared(screen?.designContext, shared);
  lines.push(...designNotesSection(b, "Screen design notes", screen?.designContext, d.project.figmaFileKey, shared));
  const json = buildClaudeJson(c, cards, []).issues[0]!;
  return page(b, "issue", lines, {
    ...json,
    replies: i.replies,
    timeline,
    visualFacts: i.visualFacts,
    screenUrl: screen ? hubUrl(b, `screen/${screen.key}`) : null,
    screenDesignContext: own,
    screenSharedNotes: sharedJson(refs),
  });
}

// ---------- screen ----------

export function renderScreenPage(b: HubBase, c: Pick<ClaudeDataset, "data">, key: string): HubPage | null {
  const d = c.data;
  const s = d.screens.find((x) => x.key === key);
  if (!s) return null;
  const category = d.categories.find((k) => k.key === s.categoryKey)?.name ?? null;
  const mine = d.issues.filter((i) => i.screenKey === key);
  const shared = sharedComponentNotes(d.screens);
  const { own, refs } = splitShared(s.designContext, shared);
  const counted = mine.filter((i) => i.duplicateOf === null);
  const platforms = d.project.platforms;
  const perPlatform = platforms.map((p: Platform) => {
    const on = counted.map((i) => i.platforms.find((x) => x.platform === p)?.status).filter(Boolean);
    const open = on.filter((v) => v === "open").length;
    const resolved = on.filter((v) => v === "resolved").length;
    const shot = s.buildShots[p];
    return {
      platform: p,
      status: screenStatus({ reviewed: s.reviewed[p], open, resolved }),
      reviewed: s.reviewed[p],
      open,
      resolved,
      buildShot: shot ? { round: shot.round, uploadedAt: shot.createdAt, uploadedBy: shot.uploadedBy, url: shot.url, aligned: shot.overlay !== null } : null,
    };
  });
  const lines = [
    ...hubHeader(b, "screen", `Screen ${screenLabel(s)}`),
    `- Key: ${s.key} · Step ${s.step}${category ? ` · Category: ${category}` : ""}${s.variantKind ? ` · Variant: ${s.variantKind}` : ""}`,
    `- Design frame: ${s.frameW} × ${s.frameH} px · Figma: ${s.figmaLink}`,
    `- Snagboard: ${stepUrl(d, s.key)}`,
    "",
    "## Per platform",
    "",
    ...perPlatform.map(
      (p) =>
        `- ${PLATFORM_LABEL[p.platform]}: ${SCREEN_STATUS_LABEL[p.status]} · ${p.open} open · ${p.resolved} resolved · build shot: ${
          p.buildShot ? `round ${p.buildShot.round}, ${p.buildShot.uploadedAt.slice(0, 10)}${p.buildShot.uploadedBy ? ` by ${p.buildShot.uploadedBy}` : ""}${p.buildShot.aligned ? ", aligned" : ""}` : "none yet"
        }`,
    ),
    "",
    `## Issues (${mine.length}, any status)`,
    "",
    ...(mine.length === 0 ? ["No issues on this screen."] : mine.map((i) => issueLine(b, i, s))),
    ...designNotesSection(b, "Design notes", s.designContext, d.project.figmaFileKey, shared),
  ];
  return page(b, "screen", lines, {
    key: s.key,
    name: s.displayName,
    stateLabel: s.stateLabel,
    step: s.step,
    category,
    figmaUrl: s.figmaLink,
    url: stepUrl(d, s.key),
    platforms: perPlatform,
    issues: mine.map((i) => ({
      number: i.number,
      severity: i.severity,
      platforms: i.platforms.map((p) => ({ platform: p.platform, status: p.status })),
      title: `${i.elementName} — ${firstLine(i.body, 80)}`,
      duplicateOf: i.duplicateOf,
      url: hubUrl(b, `issue/${i.number}`),
    })),
    designContext: own,
    sharedNotes: sharedJson(refs),
  });
}

// ---------- shared notes ----------

/** `notes.md`: the project's shared component notes, once (SPEC §9.3). */
export function renderNotesPage(b: HubBase, d: Pick<ExportDataset, "project" | "appUrl" | "screens">): HubPage {
  const shared = sharedComponentNotes(d.screens);
  const name = new Map(d.screens.map((s) => [s.key, s.displayName]));
  const lines = [
    ...hubHeader(b, "notes", "Shared notes"),
    "Component descriptions that are identical on 2 or more screens. Screen and issue pages link here instead of repeating them.",
  ];
  if (shared.length === 0) lines.push("", "No shared component notes.");
  for (const n of shared) {
    lines.push("", `## ${sharedNoteHead(n)}`, "", n.text.replace(/\s*\n+\s*/g, " / "));
    if (n.nodeId) lines.push("", `- Figma: ${figmaNodeUrl(d.project.figmaFileKey, n.nodeId)}`);
    lines.push(`- Screens: ${n.screenKeys.map((k) => `${name.get(k) ?? k} (${hubUrl(b, `screen/${k}`)})`).join(" · ")}`);
  }
  return page(b, "notes", lines, {
    sharedComponentNotes: shared.map((n) => ({ id: n.id, componentName: n.componentName, text: n.text, nodeId: n.nodeId, screens: n.screenKeys })),
  });
}

// ---------- activity ----------

export interface ActivityPageInput {
  base: HubBase;
  activity: readonly ClaudeActivity[];
  truncated: boolean;
  /** Words for the window ("2026-12-03 09:00 UTC (last 7 days)"). */
  sinceLabel: string;
  featureNames: ReadonlyMap<string, string>;
  params: Record<string, string>;
  page: number;
}

export function renderActivityPage(x: ActivityPageInput): HubPage {
  const b = x.base;
  const blocks: string[] = [];
  let day = "";
  for (const e of x.activity) {
    const d = e.at.slice(0, 10);
    if (d !== day) {
      blocks.push(`${day ? "\n" : ""}## ${d}`);
      day = d;
    }
    blocks.push(activityLine(e, x.featureNames));
  }
  const pages = paginate(blocks);
  const n = Math.min(Math.max(1, x.page), pages.length);
  const footer = pageFooter(n, pages.length, (p) => hubUrl(b, "activity", { ...x.params, page: p > 1 ? p : null }));
  const lines = [
    ...hubHeader(b, "activity", "Activity", [
      `Since: ${x.sinceLabel} · Events: ${x.activity.length}${x.truncated ? " (older events are left out; use a later since=)" : ""} · Newest first · Page ${n} of ${pages.length}`,
    ]),
    ...(x.activity.length === 0 ? ["No activity in this window."] : pages[n - 1]!),
    ...(pages.length > 1 ? footer.lines : []),
  ];
  const onPage = new Set(pages[n - 1]);
  return page(b, "activity", lines, {
    since: x.sinceLabel,
    page: n,
    pages: pages.length,
    total: x.activity.length,
    truncated: x.truncated,
    events: x.activity
      .filter((e) => onPage.has(activityLine(e, x.featureNames)))
      .map((e) => ({ at: e.at, by: e.by, type: e.type, issue: e.issue, screen: e.screenKey, text: activityLine(e, x.featureNames).replace(/^- \d\d:\d\d · /, "") })),
    prev: footer.prev,
    next: footer.next,
  });
}

// ---------- features ----------

export function renderFeaturesPage(b: HubBase, d: Pick<ExportDataset, "project" | "exportedAt" | "appUrl" | "screens" | "features">): HubPage {
  const platforms = d.project.platforms;
  const pending = platforms.map((p) => ({ platform: p, features: d.features.filter((f) => (f.platforms[p]?.status ?? "not_checked") === "not_checked").map((f) => f.name) }));
  const body = renderFeatures(d).split("\n");
  const from = body.findIndex((l) => l.startsWith("- Coverage:"));
  const lines = [
    ...hubHeader(b, "features", "Features"),
    "## Needs a verdict (Not checked)",
    "",
    ...pending.map((p) => `- ${PLATFORM_LABEL[p.platform]}: ${p.features.length === 0 ? "none" : p.features.join(", ")}`),
    "",
    ...body.slice(from >= 0 ? from : 1),
  ];
  return page(b, "features", lines, {
    needsVerdict: Object.fromEntries(pending.map((p) => [p.platform, p.features])),
    features: d.features.map((f) => ({
      key: f.key,
      name: f.name,
      kind: f.kind,
      vendor: f.vendor,
      platforms: f.platforms,
      statesToCheck: f.statesToCheck,
      screens: f.screens,
      openIssues: f.openIssues,
      assignee: f.assignee,
    })),
  });
}

// ---------- rounds ----------

export function renderRoundsPage(b: HubBase, c: Pick<ClaudeDataset, "stats">, starts: readonly Date[]): HubPage {
  const s = c.stats;
  const rows = s.perRound.map((r) => ({ ...r, startedAt: starts[r.round - 1]?.toISOString() ?? null }));
  const lines = [
    ...hubHeader(b, "rounds", "Rounds"),
    "| Round | Started | Opened | Resolved | Persisting |",
    "| --- | --- | ---: | ---: | ---: |",
    ...rows.map((r) => `| ${r.round}${r.round === s.round ? " (current)" : ""} | ${r.startedAt ? r.startedAt.slice(0, 10) : "—"} | ${r.opened} | ${r.resolved} | ${r.persisting} |`),
    "",
    `## Re-check progress, round ${s.round}`,
    "",
  ];
  if (s.round === 1) lines.push("Round 1: nothing to re-check yet.");
  for (const p of s.platforms) {
    const r = s.recheck[p];
    if (!r || s.round === 1) continue;
    const waiting = r.pending.slice(0, 15).map((w) => `${w.key} (${w.count})`);
    lines.push(
      `- ${PLATFORM_LABEL[p]}: ${r.done} / ${r.total} re-checked${r.pending.length > 0 ? ` · screens waiting: ${waiting.join(", ")}${r.pending.length > 15 ? ", …" : ""}` : ""}`,
    );
  }
  return page(b, "rounds", lines, { current: s.round, rounds: rows, recheck: s.round === 1 ? {} : s.recheck });
}

// ---------- guide ----------

export function renderRulesPage(b: HubBase, c: { data: Pick<ExportDataset, "appUrl" | "project">; live: boolean }): HubPage {
  const dict = dataDictionary(c);
  const lines = [
    ...hubHeader(b, "guide/rules", "Rules"),
    ...dict.slice(1),
    "",
    "## Hub",
    "",
    `- Numbers on overview.md and index.md come from the same code as the Snagboard dashboard and the ZIP's overview.md.`,
    `- issues.md lists open issues unless status= says otherwise (status=all = open, resolved and won't fix). Suggested and deleted issues are never in the hub.`,
    `- since=<yyyy-mm-dd> or since=round-N: issues created or changed since then (issues.md), events since then (activity.md).`,
    `- Pages are cut at about 8k tokens; the footer has the next page's URL.`,
  ];
  return page(b, "guide/rules", lines, { dictionary: dict.slice(2).map((l) => l.replace(/^- /, "")) });
}

export function renderGlossaryPage(b: HubBase): HubPage {
  const lines = [...hubHeader(b, "guide/glossary", "Glossary"), "| Term | Meaning |", "| --- | --- |", ...HUB_GLOSSARY.map(([t, m]) => `| ${t} | ${m.replace(/\|/g, "\\|")} |`)];
  return page(b, "guide/glossary", lines, { terms: HUB_GLOSSARY.map(([term, meaning]) => ({ term, meaning })) });
}

/** Example payloads (a test parses them with the shared schemas). */
export function formatExamples(slug: string, screenKey: string): { changes: unknown; suggestions: unknown } {
  return {
    changes: {
      format: CHANGES_FORMAT,
      project: slug,
      note: "Duplicates found in the PDP review",
      changes: [
        { issue: 14, set: { duplicateOf: 12 } },
        { issue: 21, set: { severity: "P1", type: "behaviour" } },
        { issue: 30, set: { status: { ios: "resolved" } } },
        { new: { screenKey, target: "design", shape: "pin", x: 0.42, y: 0.18, elementName: "Price", body: "Price uses the regular weight; the design shows bold.", severity: "P2", type: "font" } },
      ],
    },
    suggestions: {
      format: SUGGESTIONS_FORMAT,
      project: slug,
      suggestions: [
        { screenKey, target: "design", shape: "box", x: 0.05, y: 0.62, w: 0.9, h: 0.08, elementName: "Add to bag button", body: "Button corner radius is 4 in the design, the build looks square.", severity: "P3", type: "layout", platform: "both" },
      ],
    },
  };
}

export function renderFormatsPage(b: HubBase, screenKey: string): HubPage {
  const ex = formatExamples(b.project.slug, screenKey);
  const lines = [
    ...hubHeader(b, "guide/formats", "Formats"),
    `## ${CHANGES_FORMAT}`,
    "",
    "Proposed changes to existing issues (`{\"issue\": n, \"set\": {…}}`) and new issues (`{\"new\": {…}}`, a suggestion as below). A person previews every change in Snagboard (Paste from Claude) before it is applied.",
    "",
    "- `set` fields: severity (P1 · P2 · P3), type (colour · font · spacing · missing · copy · layout · behaviour, or null), assignee (or null), duplicateOf (an issue number, or null), jiraKey (ABC-123, or null), status (open · resolved · wont_fix, or per platform {\"ios\": …, \"android\": …}).",
    "- `note`: one line, shown with the change in Snagboard's activity.",
    "",
    "```json",
    JSON.stringify(ex.changes, null, 2),
    "```",
    "",
    `## ${SUGGESTIONS_FORMAT}`,
    "",
    "New issues only. x / y / w / h are fractions (0–1) of the design image (target design) or of the build shot (target build). platform: ios · android · both.",
    "",
    "```json",
    JSON.stringify(ex.suggestions, null, 2),
    "```",
  ];
  return page(b, "guide/formats", lines, { examples: ex });
}

export function renderCataloguePage(b: HubBase, features: readonly CatalogueFeature[]): HubPage {
  const active = features.filter((f) => f.active);
  const list = active.map((f) => ({
    key: f.key,
    name: f.name,
    kind: f.kind,
    vendor: f.vendor,
    matchRules: f.matchRules,
    statesToCheck: f.statesToCheck,
    notes: f.notes ? redactSecrets(f.notes) : null,
  }));
  const lines = [...hubHeader(b, "guide/catalogue", "Catalogue", [`Active features: ${list.length} (team-wide, not only this project)`])];
  for (const f of list) {
    lines.push(
      `### ${f.name}${f.vendor ? ` (${f.vendor})` : ""}`,
      `- Key: ${f.key} · Kind: ${FEATURE_KIND_LABEL[f.kind]}`,
      `- Match keywords: ${f.matchRules.length ? f.matchRules.join(", ") : "none"}`,
      `- States to check: ${f.statesToCheck.length ? f.statesToCheck.join(" · ") : "none"}`,
      ...(f.notes ? [`- Notes: ${f.notes.replace(/\s*\n\s*/g, " ")}`] : []),
      "",
    );
  }
  if (list.length === 0) lines.push("No active features in the catalogue.");
  return page(b, "guide/catalogue", lines, { features: list });
}
