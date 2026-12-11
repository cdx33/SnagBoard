import { ISSUE_TYPE_LABEL, PLATFORM_LABEL } from "@shared/constants";
import { elementFacts } from "@shared/element";
import { firstLine } from "@/lib/issues/rules";
import { expectedLabel, filterText, issueUrl, linkPlatform, projectUrl, snagId, STATUS_WORD, utcStamp, whereText } from "./format";
import type { ExportDataset, ExportIssue, ExportScreen } from "./types";

/**
 * Fix in Cursor tasks (`snag-tasks@7`, SPEC §9.1): one structured task per issue — Summary · Where · Reported ·
 * Expected (attached specs only) · Measured · Acceptance criteria · Steps for you (only when given, from the template) ·
 * Image. One issue = a task document with the steps inside; several = one document grouped by screen, then feature
 * (the Send text states the steps once, in the template above the data). Without `steps` it is data only (hub
 * `tasks.md`, the ZIP's tasks.md).
 */

export const TASKS_FORMAT = "snag-tasks@7";

export interface TaskOptions {
  /** The template's "Steps for you" (Markdown list), put inside a single task. Omitted = data only. */
  steps?: string | null;
  /** The hub issue page of an issue (team requests while the hub is on); omitted = no hub link. */
  hubIssueUrl?: ((n: number) => string) | null;
}

type Dataset = Pick<ExportDataset, "appUrl" | "project" | "filter" | "screens" | "issues" | "exportedAt">;

/** The platforms the task is about: the filter's one, else the open ones, else all. */
function taskPlatforms(d: Pick<ExportDataset, "filter">, i: ExportIssue) {
  if (d.filter.platform) {
    const on = i.platforms.filter((p) => p.platform === d.filter.platform);
    if (on.length) return on;
  }
  const open = i.platforms.filter((p) => p.status === "open");
  return open.length ? open : i.platforms;
}

const screenText = (s: ExportScreen | undefined) =>
  s ? `${s.displayName}${s.stateLabel ? ` (state: ${s.stateLabel})` : ""} · step ${s.step}` : "Unknown screen";

/** The element as it appears in the task: Figma path, kind and size, node id; else the typed name. */
function elementText(d: Pick<ExportDataset, "project">, i: ExportIssue): string {
  const f = elementFacts(i.element, d.project.figmaFileKey);
  if (!f) return i.elementName;
  return [f.label, `node \`${f.nodeId}\``, ...(f.tag ? [f.tag === "approximate" ? "approximate (build shot not aligned)" : f.tag] : [])].join(" · ");
}

/** Testable, plain checks a reviewer can tick: from Expected, the description and the platforms (SPEC §9.1). */
export function acceptanceCriteria(i: Pick<ExportIssue, "expected" | "expectedConfirmed" | "type" | "body" | "elementName" | "platforms">, platforms: readonly { platform: ExportIssue["platforms"][number]["platform"] }[]): string[] {
  const what = i.elementName;
  const out: string[] = [];
  if (i.expected && i.expectedConfirmed) out.push(`${what} matches Expected (from Figma): ${i.expected}`);
  else if (i.expected) out.push(`${what} matches the Figma layer (the unconfirmed Expected — ${i.expected} — is only a hint)`);
  switch (i.type) {
    case "missing":
      out.push(`${what} is shown as in the design`);
      break;
    case "copy":
      out.push(`The text of ${what} matches the design exactly`);
      break;
    case "behaviour":
      out.push(`${what} behaves as described under Reported`);
      break;
    default:
      out.push(`The problem under Reported is gone: "${firstLine(i.body, 120)}"`);
  }
  out.push(`Checked on ${platforms.map((p) => PLATFORM_LABEL[p.platform]).join(" and ")}`);
  out.push("No unrelated code or screens changed");
  return out.map((c) => `- [ ] ${c}`);
}

/** One task. `h` = heading level of its title (sections are one level below). */
function task(d: Dataset, i: ExportIssue, screen: ExportScreen | undefined, h: number, opts: TaskOptions, withSteps: boolean): string[] {
  const p = linkPlatform(d, i);
  const plats = taskPlatforms(d, i);
  const sec = (t: string) => ["", `${"#".repeat(h + 1)} ${t}`, ""];
  const statuses = plats.map((x) => `${PLATFORM_LABEL[x.platform]} ${STATUS_WORD[x.status]}`).join(" · ");
  const summary = [snagId(i.number), i.severity, ...(i.type ? [ISSUE_TYPE_LABEL[i.type]] : []), statuses].join(" · ");
  const f = elementFacts(i.element, d.project.figmaFileKey);
  const links = [`[Snagboard issue](${issueUrl(d, i.screenKey, i.number, p)})`];
  if (opts.hubIssueUrl) links.push(`[Hub issue page](${opts.hubIssueUrl(i.number)})`);
  if (f?.figmaNode) links.push(`[Figma layer](${f.figmaNode})`);
  if (screen) links.push(`[Figma frame](${screen.figmaLink})`);

  const lines = [
    `${"#".repeat(h)} ${snagId(i.number)} — ${screen?.displayName ?? "Unknown screen"} › ${i.elementName}`,
    ...sec("Summary"),
    `${summary} — ${firstLine(i.body, 120)}`,
    ...sec("Where"),
    `- **Screen:** ${screenText(screen)}`,
    ...(i.feature ? [`- **Feature:** ${i.feature.name}`] : []),
    `- **Platforms:** ${plats.map((x) => PLATFORM_LABEL[x.platform]).join(", ")}`,
    `- **Element:** ${elementText(d, i)}`,
    `- **Position:** ${whereText(i)}`,
    `- **Links:** ${links.join(" · ")}`,
    ...sec("Reported"),
    ...i.body.split(/\r?\n/).map((line) => (line.trim() === "" ? ">" : `> ${line}`)),
  ];
  const latest = i.replies[i.replies.length - 1];
  if (latest) lines.push("", `Latest reply (${latest.authorName}): ${latest.body.replace(/\s+/g, " ").slice(0, 200)}`);
  if (i.expected) lines.push(...sec(expectedLabel(i)), `- ${i.expected}`);
  else lines.push(...sec("Expected"), "None attached — compare with the Figma layer.");
  lines.push(...sec("Measured"), i.measured ? `- ${i.measured}` : "Not measured.");
  lines.push(...sec("Acceptance criteria"), ...acceptanceCriteria(i, plats));
  if (withSteps && opts.steps) lines.push(...sec("Steps for you"), opts.steps.trim());
  lines.push(...sec("Image"), `Attached separately (${snagId(i.number)}.png).`);
  return lines;
}

/** Groups in document order: screens in project order, then feature name ("No feature" last), then number. */
export function taskGroups(d: Pick<ExportDataset, "screens" | "issues">): { screen: ExportScreen | undefined; screenKey: string; feature: string | null; issues: ExportIssue[] }[] {
  const order = new Map(d.screens.map((s, n) => [s.key, n]));
  const byKey = new Map(d.screens.map((s) => [s.key, s]));
  const sorted = [...d.issues].sort(
    (a, b) =>
      (order.get(a.screenKey) ?? Infinity) - (order.get(b.screenKey) ?? Infinity) ||
      (a.feature === null ? 1 : 0) - (b.feature === null ? 1 : 0) ||
      (a.feature?.name ?? "").localeCompare(b.feature?.name ?? "") ||
      a.number - b.number,
  );
  const groups: ReturnType<typeof taskGroups> = [];
  for (const i of sorted) {
    const last = groups[groups.length - 1];
    const feature = i.feature?.name ?? null;
    if (last && last.screenKey === i.screenKey && last.feature === feature) last.issues.push(i);
    else groups.push({ screen: byKey.get(i.screenKey), screenKey: i.screenKey, feature, issues: [i] });
  }
  return groups;
}

export function renderTasks(d: Dataset, opts: TaskOptions = {}): string {
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  // One issue: the task is the document, Steps for you inside it.
  if (d.issues.length === 1) {
    const i = d.issues[0]!;
    const out = [
      ...task(d, i, screenByKey.get(i.screenKey), 1, opts, true),
      "",
      `<!-- ${TASKS_FORMAT} · ${d.project.name} · ${projectUrl(d)} · Round ${d.project.currentRound} · ${utcStamp(d.exportedAt)} -->`,
    ];
    return `${out.join("\n")}\n`;
  }
  const out = [
    `# Fix in Cursor — ${d.project.name}`,
    `- Project: ${projectUrl(d)}`,
    `- Exported: ${utcStamp(d.exportedAt)} · Round ${d.project.currentRound} · Filter: ${filterText(d.filter)}`,
    `- Platforms: ${d.project.platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}`,
    `- Tasks: ${d.issues.length} · grouped by screen, then feature`,
    "",
    `<!-- ${TASKS_FORMAT} -->`,
  ];
  if (d.issues.length === 0) out.push("", "No issues match this filter.");
  for (const b of taskBlocks(d, opts)) out.push("", b.text);
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}

/**
 * The batch body as blocks (data only, no steps): a `## <screen> › <feature>` heading per group, then one `###` task per
 * issue (`number` set). The hub pages `tasks.md` with them.
 */
export function taskBlocks(d: Dataset, opts: TaskOptions = {}): { text: string; number: number | null }[] {
  const out: { text: string; number: number | null }[] = [];
  for (const g of taskGroups(d)) {
    out.push({ text: `## ${g.screen ? screenText(g.screen) : "Unknown screen"} › ${g.feature ?? "No feature"}`, number: null });
    for (const i of g.issues) out.push({ text: task(d, i, g.screen, 3, opts, false).join("\n"), number: i.number });
  }
  return out;
}

/** One data-only task (hub `task/<n>.md`, ZIP): title at heading level `h`, no steps. */
export function renderTaskData(d: Dataset, i: ExportIssue, h = 2, opts: Omit<TaskOptions, "steps"> = {}): string[] {
  return task(d, i, d.screens.find((s) => s.key === i.screenKey), h, opts, false);
}
