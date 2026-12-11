import { ISSUE_TYPE_LABEL, PLATFORM_LABEL, type Platform } from "@shared/constants";
import { elementFacts, elementLabel, specText } from "@shared/element";
import { platformFactsText } from "@shared/visual-facts";
import { initialPlatform, platformsOf, type VennPlatformChoice } from "@shared/venn";
import { expectedLabel, filterText, issueUrl, projectUrl, snagId, utcStamp } from "./format";
import type { ExportDataset, ExportIssue, ExportScreen } from "./types";

/**
 * Fix with Venn proposal tasks (`snag-tasks@8`, SPEC §9.1, B19): one concise task per issue for Cursor with the Venn MCP —
 * header, Store, Problem, Expected, Element, Measured, optional links, Task, Done when, write-back line. A batch = one
 * header block + one compact entry per issue, grouped by screen. Without `wording` the tasks are data only (hub
 * `tasks.md` / `task/<n>.md`, the Export for Claude ZIP): no Task, no write-back, links always included.
 */

export const TASKS_FORMAT = "snag-tasks@8";

/** The template's wording (`prompts/send/fix-with-venn-proposal.md`), with `{store}`, `{scope}`, `{stores}` placeholders. */
export interface VennWording {
  /** The numbered Task steps (Markdown list). */
  task: string;
  submitOff: string;
  submitOn: string;
  compare: string;
  /** Batch-only lines (one proposal per screen/theme change…). */
  batch: string;
  /** The write-back line, with `{n}`. */
  writeBack: string;
}

export interface TaskOptions {
  /** Venn store key for UAT; null/empty = "not set — ask me". Default: the project's. */
  store?: string | null;
  /** Platform choice; `auto` (default) = each issue's open platforms. */
  platform?: VennPlatformChoice;
  /** Include the Figma layer link (dialog option; data-only mode always includes it). */
  figmaLink?: boolean;
  /** Include the Snagboard issue link. */
  issueLink?: boolean;
  /** Stores to compare with; empty = no compare line. */
  compare?: readonly string[];
  /** Submit for review automatically. */
  submit?: boolean;
  /** The template's wording; omitted = data only. */
  wording?: VennWording | null;
  /** The hub issue page of an issue (team requests while the hub is on; hub pages); omitted = no hub link. */
  hubIssueUrl?: ((n: number) => string) | null;
}

type Dataset = Pick<ExportDataset, "appUrl" | "project" | "filter" | "screens" | "issues" | "exportedAt">;

/** Splits the template body into its wording sections (`## Task`, `## Submit off`, …). Missing sections → "". */
export function parseVennWording(body: string): VennWording {
  const section = (name: string) => {
    const m = new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(body);
    return m ? m[1]!.trim() : "";
  };
  return {
    task: section("Task"),
    submitOff: section("Submit off"),
    submitOn: section("Submit on"),
    compare: section("Compare"),
    batch: section("Batch"),
    writeBack: section("Write back"),
  };
}

const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, k: string) => values[k] ?? all);

const platformWords = (list: readonly Platform[]) => list.map((p) => PLATFORM_LABEL[p]).join(" and ");

/** The issue's platforms limited to the project's (all of them when none match). */
function onProject(d: Pick<ExportDataset, "project">, i: Pick<ExportIssue, "platforms">) {
  const on = i.platforms.filter((p) => d.project.platforms.includes(p.platform));
  return on.length ? on : i.platforms;
}

/** The platforms one task is about (SPEC §9.1): the choice, or each issue's open platforms (`auto`). */
export function taskPlatforms(d: Pick<ExportDataset, "project" | "filter">, i: Pick<ExportIssue, "platforms">, choice: VennPlatformChoice = "auto"): Platform[] {
  const own = onProject(d, i);
  if (choice !== "auto") {
    const picked = platformsOf(choice).filter((p) => d.project.platforms.includes(p) || own.some((x) => x.platform === p));
    if (picked.length) return picked;
  }
  if (d.filter.platform && own.some((p) => p.platform === d.filter.platform)) return [d.filter.platform];
  return platformsOf(initialPlatform({ platforms: own }, d.project.platforms));
}

/** "iOS is fine" / "iOS: won't fix" / "Not reported on iOS" / "Also open on iOS" for each project platform not in the task. */
export function platformDifference(d: Pick<ExportDataset, "project">, i: Pick<ExportIssue, "platforms">, chosen: readonly Platform[]): string[] {
  if (d.project.platforms.length < 2) return [];
  return d.project.platforms
    .filter((p) => !chosen.includes(p))
    .map((p) => {
      const s = i.platforms.find((x) => x.platform === p)?.status;
      const label = PLATFORM_LABEL[p];
      if (!s) return `Not reported on ${label}.`;
      if (s === "resolved") return `${label} is fine.`;
      if (s === "wont_fix") return `${label}: won't fix.`;
      return `Also open on ${label}.`;
    });
}

const oneParagraph = (text: string, max = 300) => {
  const flat = text.replace(/\s+/g, " ").trim();
  const cut = flat.length > max ? `${flat.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : flat;
  return /[.!?…:]$/.test(cut) ? cut : `${cut}.`;
};

/** `Expected (from Figma): …`, `Expected (unconfirmed): …`, `Reference (Figma spec): …` or null. */
export function expectedText(i: Pick<ExportIssue, "expected" | "expectedConfirmed" | "element">): { label: string; value: string } | null {
  if (i.expected) return { label: expectedLabel(i), value: i.expected };
  const spec = i.element?.nodeId ? specText(i.element) : null;
  return spec ? { label: "Reference (Figma spec)", value: spec } : null;
}

const elementText = (i: Pick<ExportIssue, "element" | "elementName">) => (i.element?.nodeId ? elementLabel(i.element) : i.elementName);

/** One sentence (SPEC §9.1): the element + Expected (or the reference) + the platform. */
export function doneWhen(i: Pick<ExportIssue, "expected" | "expectedConfirmed" | "element" | "elementName" | "type">, screen: string, platforms: readonly Platform[]): string {
  const what = `${i.elementName} on ${screen}`;
  const on = `on ${platformWords(platforms)}`;
  const e = expectedText(i);
  if (e && i.expected) return `${what} matches ${i.expected} ${on}.`;
  if (e) return `${what} matches the Figma reference (${e.value}) ${on}.`;
  switch (i.type) {
    case "missing":
      return `${what} is shown as in the design ${on}.`;
    case "copy":
      return `The text of ${what} matches the design exactly ${on}.`;
    case "behaviour":
      return `${what} behaves as designed ${on}.`;
    default:
      return `${what} matches the design and the problem is gone ${on}.`;
  }
}

const screenName = (s: ExportScreen | undefined) => (s ? `${s.displayName}${s.stateLabel ? ` (${s.stateLabel})` : ""}` : "Unknown screen");

const storeKey = (d: Pick<ExportDataset, "project">, opts: TaskOptions) => {
  const s = opts.store === undefined ? (d.project.vennStoreKey ?? null) : opts.store;
  return s && s.trim() ? s.trim() : null;
};
const storeLine = (store: string | null) => (store ? `Store: ${store} (Venn MCP)` : "Store: not set — ask me which UAT store before reading config (Venn MCP)");

/** The data lines of one issue (no Task): header, Problem, Expected, Element, Measured, links, Done when. */
function issueLines(d: Dataset, i: ExportIssue, screen: ExportScreen | undefined, plats: Platform[], opts: TaskOptions, dataOnly: boolean): { header: string; body: string[]; done: string } {
  const header = [snagId(i.number), i.severity, platformWords(plats).replace(" and ", " + "), `${screenName(screen)} › ${i.elementName}`].join(" · ");
  const body: string[] = [];
  const typeTag = i.type ? ` [${ISSUE_TYPE_LABEL[i.type]}]` : "";
  body.push(`Problem${typeTag}: ${[oneParagraph(i.body), ...platformDifference(d, i, plats)].join(" ")}`);
  const e = expectedText(i);
  if (e) body.push(`${e.label}: ${e.value}`);
  body.push(`Element: ${elementText(i)}`);
  for (const p of plats) {
    const f = i.visualFacts?.[p];
    if (f) body.push(`Measured (${PLATFORM_LABEL[p]}): ${platformFactsText(f)}`);
  }
  const facts = elementFacts(i.element, d.project.figmaFileKey);
  if (dataOnly || opts.figmaLink) {
    if (facts?.figmaNode) body.push(`Figma layer: ${facts.figmaNode}`);
    else if (screen) body.push(`Figma frame: ${screen.figmaLink}`);
  }
  if (dataOnly || opts.issueLink) body.push(`Snagboard issue: ${issueUrl(d, i.screenKey, i.number, plats.length === 1 ? plats[0] : null)}`);
  if (opts.hubIssueUrl) body.push(`Hub issue page: ${opts.hubIssueUrl(i.number)}`);
  if (i.proposalUrl) body.push(`Proposal: ${i.proposalUrl}`);
  return { header, body, done: `Done when: ${doneWhen(i, screenName(screen), plats)}` };
}

/** The Task block (numbered steps + compare line), filled for one platform scope. */
function taskBlock(w: VennWording, store: string | null, scope: string, opts: TaskOptions): string[] {
  const submit = opts.submit ? w.submitOn : w.submitOff;
  const out = fill(w.task, { store: store ?? "UAT", scope, submit }).split("\n");
  if (opts.compare && opts.compare.length > 0) out.push(fill(w.compare, { stores: opts.compare.join(", ") }));
  return out;
}

const scopeOf = (plats: readonly Platform[]) => (plats.length === 1 ? ` — ${PLATFORM_LABEL[plats[0]!]} settings where the config is platform-specific` : "");

/** One single-issue task (the Copy text of Fix with Venn proposal for one issue). */
function singleTask(d: Dataset, i: ExportIssue, opts: TaskOptions): string[] {
  const screen = d.screens.find((s) => s.key === i.screenKey);
  const plats = taskPlatforms(d, i, opts.platform ?? "auto");
  const store = storeKey(d, opts);
  const { header, body, done } = issueLines(d, i, screen, plats, opts, !opts.wording);
  const out = [header, storeLine(store), "", ...body];
  if (opts.wording) out.push("", "Task:", ...taskBlock(opts.wording, store, scopeOf(plats), opts));
  out.push("", done);
  if (opts.wording?.writeBack) out.push(`Write back: ${fill(opts.wording.writeBack, { n: String(i.number) })}`);
  return out;
}

/** Groups in document order: screens in project order, then issue number. */
export function taskGroups(d: Pick<ExportDataset, "screens" | "issues">): { screen: ExportScreen | undefined; screenKey: string; issues: ExportIssue[] }[] {
  const order = new Map(d.screens.map((s, n) => [s.key, n]));
  const byKey = new Map(d.screens.map((s) => [s.key, s]));
  const sorted = [...d.issues].sort((a, b) => (order.get(a.screenKey) ?? Infinity) - (order.get(b.screenKey) ?? Infinity) || a.number - b.number);
  const groups: ReturnType<typeof taskGroups> = [];
  for (const i of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.screenKey === i.screenKey) last.issues.push(i);
    else groups.push({ screen: byKey.get(i.screenKey), screenKey: i.screenKey, issues: [i] });
  }
  return groups;
}

/** One compact batch entry: `- header` then the data lines indented. */
function entry(d: Dataset, i: ExportIssue, screen: ExportScreen | undefined, opts: TaskOptions): string {
  const plats = taskPlatforms(d, i, opts.platform ?? "auto");
  const { header, body, done } = issueLines(d, i, screen, plats, opts, !opts.wording);
  return [`- ${header}`, ...[...body, done].map((l) => `  ${l}`)].join("\n");
}

/**
 * The batch body as blocks: a `## <screen>` heading per group, then one entry per issue (`number` set). The hub pages
 * `tasks.md` with them.
 */
export function taskBlocks(d: Dataset, opts: TaskOptions = {}): { text: string; number: number | null }[] {
  const out: { text: string; number: number | null }[] = [];
  for (const g of taskGroups(d)) {
    out.push({ text: `## ${screenName(g.screen)}${g.screen ? ` · step ${g.screen.step}` : ""}`, number: null });
    for (const i of g.issues) out.push({ text: entry(d, i, g.screen, opts), number: i.number });
  }
  return out;
}

const platformChoiceText = (c: VennPlatformChoice | undefined) => (!c || c === "auto" ? "as reported (each issue's open platforms)" : c === "both" ? "iOS and Android" : PLATFORM_LABEL[c]);

/** The Copy text: one issue = a single task; several = header block + entries grouped by screen. Data only without `wording`. */
export function renderTasks(d: Dataset, opts: TaskOptions = {}): string {
  if (d.issues.length === 1 && opts.wording) return `${singleTask(d, d.issues[0]!, opts).join("\n")}\n`;
  const store = storeKey(d, opts);
  const w = opts.wording;
  const out = [
    `# Fix with Venn proposal — ${d.project.name}`,
    storeLine(store),
    `Issues: ${d.issues.length} · grouped by screen · Platform: ${platformChoiceText(opts.platform)}`,
  ];
  if (w) {
    out.push("", "Task, for each issue:", ...taskBlock(w, store, " — on the platform(s) named in each issue where the config is platform-specific", opts));
    if (w.batch) out.push(w.batch);
    if (w.writeBack) out.push(`Write back one line per issue: ${fill(w.writeBack, { n: "n" })}`);
  } else {
    out.push(`Project: ${projectUrl(d)} · Exported: ${utcStamp(d.exportedAt)} · Round ${d.project.currentRound} · Filter: ${filterText(d.filter)}`);
  }
  out.push("", `<!-- ${TASKS_FORMAT} -->`);
  if (d.issues.length === 0) out.push("", "No issues match this filter.");
  for (const b of taskBlocks(d, opts)) out.push("", b.text);
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}

/** One data-only task (hub `task/<n>.md`, ZIP): `#`-level title, then the data lines. */
export function renderTaskData(d: Dataset, i: ExportIssue, h = 2, opts: Omit<TaskOptions, "wording"> = {}): string[] {
  const [header, ...rest] = singleTask(d, i, { ...opts, wording: null });
  return [`${"#".repeat(h)} ${header}`, ...rest];
}

/** The card platform for a task (Copy image / Download): the chosen one, or the first open of the task's platforms. */
export function cardPlatformFor(d: Pick<ExportDataset, "project" | "filter">, i: Pick<ExportIssue, "platforms">, choice: VennPlatformChoice = "auto"): Platform | null {
  const plats = taskPlatforms(d, i, choice);
  const open = plats.find((p) => i.platforms.some((x) => x.platform === p && x.status === "open"));
  return open ?? plats[0] ?? null;
}
