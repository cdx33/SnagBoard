import { describe, expect, it } from "vitest";
import { changesSchema } from "@shared/changes-schema";
import { claudeExportSchema } from "@shared/claude-export-schema";
import { suggestionsSchema } from "@shared/suggestions-schema";
import { isBaselineStale, staleText, type ClaudeHubState } from "@/lib/claude-setup/types";
import { customInstructions, firstQuestion, HUB_URL_PLACEHOLDER } from "@/lib/claude-setup/instructions";
import { claudeBundle } from "@/lib/claude/bundle";
import { buildClaudeJson } from "@/lib/claude/data-json";
import { planCards } from "@/lib/claude/files";
import { BASELINE_OPTIONS } from "@/lib/claude/options";
import { estimateTokens } from "@/lib/claude/estimate";
import type { ExportIssue, ExportScreen } from "@/lib/exports/types";
import { HUB_INDEX_MAX_CHARS, HUB_PAGE_CHARS, hubUrl, paginate, redactSecrets, type HubBase } from "@/lib/hub/format";
import { formatExamples, hubPages, issueLine, renderFormatsPage, renderIndex, renderIssuePage, renderIssuesPage, renderNotesPage, renderTaskPage, renderTasksPage, renderRoundsPage, renderScreenPage } from "@/lib/hub/pages";
import type { JourneyPayload } from "@/lib/journey/types";
import { computeStats } from "@/server/stats";
import { claudeDataset, statsInput } from "./claude-fixture";
import { dataset, issues as fixtureIssues, screens as fixtureScreens } from "./export-fixture";

/** Claude hub renderers (SPEC §9.3), the Project baseline preset (§9.2) and the stale-baseline rule (§8.7). Pure. */

const base: HubBase = {
  appUrl: "https://snag.example.com",
  key: "K".repeat(24),
  project: { name: "Sample app", slug: "abcdefghjkmn", round: 2, platforms: ["ios", "android"], figmaUrl: "https://www.figma.com/design/X/" },
  asOf: new Date("2026-12-10T14:20:00.000Z"),
};

const journey: JourneyPayload = {
  journey: {
    stages: [{ id: "review", title: "Review", status: "current", reason: "3 screens left", actions: [] }],
    current: "review",
    index: 4,
    done: 3,
    ready: false,
    round: 2,
  },
  next: { id: "review", sentence: "Review the 3 screens left.", primary: { kind: "href", label: "Continue", href: "/p/x" }, secondary: null },
} as unknown as JourneyPayload;

/** A big project: 150 screens in 25 categories, 1,000 issues. */
function bigDataset() {
  const screens: ExportScreen[] = Array.from({ length: 150 }, (_, n) => ({ ...fixtureScreens[0]!, key: `200-${n + 1}`, displayName: `SCREEN ${n + 1}`, categoryKey: `cat${n % 25}`, step: n + 1 }));
  const categories = Array.from({ length: 25 }, (_, n) => ({ key: `cat${n}`, name: `Category ${n}` }));
  const issues: ExportIssue[] = Array.from({ length: 1000 }, (_, n) => ({
    ...fixtureIssues[1]!,
    number: n + 1,
    screenKey: screens[n % 150]!.key,
    body: `Issue ${n + 1}: the price colour is wrong and the label wraps onto two lines on small phones`,
    replies: [],
    duplicateOf: null,
    duplicates: [],
  }));
  const data = dataset({ screens, categories, issues });
  return { data, stats: computeStats(statsInput(data)) };
}

describe("hub format helpers", () => {
  it("builds absolute URLs with only the given params", () => {
    expect(hubUrl(base, "issues", { severity: "P1,P2", platform: null, page: 2 })).toBe(`https://snag.example.com/c/${base.key}/issues.md?severity=P1,P2&page=2`);
    expect(hubUrl(base, "issue/12", undefined, "json")).toBe(`https://snag.example.com/c/${base.key}/issue/12.json`);
  });

  it("pages greedily, keeping blocks whole", () => {
    const blocks = Array.from({ length: 10 }, (_, i) => `${i}`.padEnd(99, "x"));
    const pages = paginate(blocks, 350);
    expect(pages.map((p) => p.length)).toEqual([3, 3, 3, 1]);
    expect(pages.flat()).toEqual(blocks);
    expect(paginate([])).toEqual([[]]);
  });

  it("redacts values that look like secrets in catalogue notes", () => {
    expect(redactSecrets("API key: sk_live_abcdefghijklmnop1234 for prod")).toBe("API key: [redacted] for prod");
    expect(redactSecrets("password=hunter2")).toBe("password=[redacted]");
    expect(redactSecrets("Header Bearer abc.def-ghi")).toBe("Header Bearer [redacted]");
    expect(redactSecrets("id 3f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d")).toBe("id [redacted]");
    expect(redactSecrets("Shows in the cart drawer; check the subscribe toggle.")).toBe("Shows in the cart drawer; check the subscribe toggle.");
  });
});

describe("hub pages", () => {
  it("index stays under ~10k tokens for 150 screens / 1,000 issues and lists ready-made filter URLs", () => {
    const { data, stats } = bigDataset();
    const page = renderIndex({ base, c: { stats, featureStats: { total: 3, coverage: {}, notChecked: [] }, data }, journey, firstPassCompletedAt: null });
    expect(page.md.length).toBeLessThan(HUB_INDEX_MAX_CHARS);
    expect(Math.ceil(page.md.length / 4)).toBeLessThan(10_000);
    expect(page.md).toContain("Format: snag-hub@1");
    expect(page.md).toContain("<!-- snag-hub@1 page=index -->");
    expect(page.md).toContain(`${base.appUrl}/c/${base.key}/issues.md?severity=P1`);
    expect(page.md).toContain(`/issues.md?platform=android&severity=P1`);
    expect(page.md).toContain(`/activity.md?since=round-2`);
    expect(page.json).toMatchObject({ format: "snag-hub@1", page: "index", data: { headline: { all: { open: stats.counts.open } } } });
  });

  it("issues.md: one line per issue, pages of ~8k tokens with absolute previous / next URLs", () => {
    const { data } = bigDataset();
    const first = renderIssuesPage({ base, c: { data }, params: { severity: "P2" }, since: null, page: 1 });
    const pages = (first.json.data as { pages: number }).pages;
    expect(pages).toBeGreaterThan(2);
    expect(first.md).toContain(`Page 1 of ${pages}`);
    expect(first.md).toContain(`Next: ${base.appUrl}/c/${base.key}/issues.md?severity=P2&page=2`);
    expect(first.md).not.toContain("Previous:");
    const second = renderIssuesPage({ base, c: { data }, params: { severity: "P2" }, since: null, page: 2 });
    expect(second.md).toContain(`Previous: ${base.appUrl}/c/${base.key}/issues.md?severity=P2`);
    // Every issue appears on exactly one page.
    const seen: number[] = [];
    for (let p = 1; p <= pages; p += 1) {
      const page = renderIssuesPage({ base, c: { data }, params: {}, since: null, page: p });
      expect(page.md.length).toBeLessThan(HUB_PAGE_CHARS + 1500);
      seen.push(...(page.json.data as { issues: { number: number }[] }).issues.map((i) => i.number));
    }
    expect(seen.sort((a, b) => a - b)).toEqual(data.issues.map((i) => i.number).sort((a, b) => a - b));
    const last = renderIssuesPage({ base, c: { data }, params: {}, since: null, page: 999 });
    expect(last.md).toContain(`Page ${pages} of ${pages}`);
  });

  it("tasks.md: data-only snag-tasks@7 tasks grouped by screen › feature, paged; task/<n>.md one task (B17)", () => {
    const { data } = bigDataset();
    const first = renderTasksPage({ base, c: { data }, params: {}, since: null, page: 1 });
    const pages = (first.json.data as { pages: number }).pages;
    expect(pages).toBeGreaterThan(1);
    expect(first.md).toContain("<!-- snag-hub@1 page=tasks -->");
    expect(first.md).toContain("Format: snag-tasks@7 (data only)");
    expect(first.md).toMatch(/^## .+ · step \d+ › .+$/m);
    expect(first.md).toMatch(/^### SNAG-\d+ — /m);
    expect(first.md).toContain("#### Acceptance criteria");
    expect(first.md).not.toContain("Steps for you");
    expect(first.md).toContain(`[Hub issue page](${base.appUrl}/c/${base.key}/issue/`);
    expect(first.md).toContain(`Next: ${base.appUrl}/c/${base.key}/tasks.md?page=2`);
    const seen: number[] = [];
    for (let p = 1; p <= pages; p += 1) {
      const page = renderTasksPage({ base, c: { data }, params: {}, since: null, page: p });
      expect(page.md.length).toBeLessThan(HUB_PAGE_CHARS + 4000);
      seen.push(...(page.json.data as { tasks: { number: number }[] }).tasks.map((t) => t.number));
    }
    expect(seen.sort((a, b) => a - b)).toEqual(data.issues.map((i) => i.number).sort((a, b) => a - b));

    const c = claudeDataset();
    const one = claudeDataset({ data: { issues: c.data.issues.filter((i) => i.number === 12) } });
    const task = renderTaskPage(base, one);
    expect(task.md).toContain("<!-- snag-hub@1 page=task -->");
    expect(task.md).toMatch(/^## SNAG-12 — /m);
    expect(task.md).toContain("### Reported");
    expect(task.md).not.toContain("Steps for you");
    expect(task.json.data).toMatchObject({ format: "snag-tasks@7", number: 12, issueUrl: `${base.appUrl}/c/${base.key}/issue/12.md` });
    expect(hubPages(base).map((p) => p.page)).toEqual(expect.arrayContaining(["Tasks", "Task"]));
  });

  it("index lists hidden duplicate screens once, only when there are any (B17)", () => {
    const { data, stats } = bigDataset();
    const input = (hiddenScreens: typeof data.hiddenScreens) => ({ base, c: { stats, featureStats: { total: 3, coverage: {}, notChecked: [] }, data: { ...data, hiddenScreens } }, journey, firstPassCompletedAt: null });
    expect(renderIndex(input([])).md).not.toContain("Hidden duplicate screens");
    const hidden = [{ key: "101-9", displayName: "PDP copy", stateLabel: null, duplicateOf: "101-2", duplicateOfName: "PDP", note: "Same frame", markedAt: null, markedBy: "Anna" }];
    const page = renderIndex(input(hidden));
    expect(page.md).toContain("## Hidden duplicate screens");
    expect(page.md).toContain(`- PDP copy → duplicate of PDP · ${base.appUrl}/p/${data.project.slug}/s/101-9 · Note: Same frame`);
    expect((page.json.data as { hiddenScreens: unknown[] }).hiddenScreens).toHaveLength(1);
  });

  it("an issue line carries severity, status per platform, screen › element, type, feature, assignee, Jira and the URL", () => {
    const i = { ...fixtureIssues[1]!, jiraKey: "ABC-123" };
    const line = issueLine(base, i, fixtureScreens.find((s) => s.key === i.screenKey));
    expect(line).toMatch(/^- SNAG-12 · P2 · iOS open · Android resolved · .+ › Price — .+ · Colour · Sale price · @Ben · ABC-123 · https:\/\/snag\.example\.com\/c\/K+\/issue\/12\.md$/);
  });

  it("screen and rounds pages render from the dataset", () => {
    const c = claudeDataset({ platforms: ["ios", "android"] });
    const screen = renderScreenPage(base, c, c.data.issues[0]!.screenKey)!;
    expect(screen.md).toContain("## Per platform");
    expect(screen.md).toContain("SNAG-");
    expect(renderScreenPage(base, c, "999-9")).toBeNull();
    const rounds = renderRoundsPage(base, c, [new Date("2026-12-01T09:00:00Z"), new Date("2026-12-02T09:00:00Z")]);
    expect(rounds.md).toContain("| 1 | 2026-12-01 |");
    expect(rounds.md).toContain("(current)");
  });

  it("screen pages list the design notes grouped with Figma node links; issue pages repeat them (B15)", () => {
    const c = claudeDataset();
    const page = renderScreenPage(base, c, "101-2")!;
    expect(page.md).toContain("## Design notes");
    expect(page.md).toContain("- Heading: pdp (product display page)");
    for (const h of ["### Labels", "### Notes", "### Dev Mode annotations", "### Component descriptions", "### Figma comments"]) expect(page.md).toContain(h);
    expect(page.md).toContain("- Annotation (Size chip): Tap opens the size guide · [Figma](https://www.figma.com/design/FILE/?node-id=101-551)");
    expect(page.md).toContain("node-id=I101-540%3B12-3");
    expect((page.json.data as { designContext: unknown }).designContext).toMatchObject({ heading: "pdp (product display page)" });
    expect(renderScreenPage(base, c, "101-1")!.md).toContain("No design notes for this screen.");

    const one = claudeDataset({ data: { issues: c.data.issues.filter((i) => i.number === 12) } });
    const issuePage = renderIssuePage(base, one, []);
    expect(issuePage.md).toContain("## Screen design notes");
    expect(issuePage.md).toContain("### Notes");
  });

  it("a shared component note is listed once on notes.md; screen and issue pages link to it (B15)", () => {
    const gwp = { source: "component" as const, text: "Shows the free gift progress", nodeId: "I101:9;12:3", nodeName: "SuperListCell-GWP" };
    const data = { screens: fixtureScreens.map((x) => (x.key === "101-3" ? { ...x, designContext: { section: null, heading: "cart", items: [gwp] } } : x)) };
    const c = claudeDataset({ data });
    const notes = renderNotesPage(base, c.data);
    expect(notes.md).toContain("## S1 · SuperListCell-GWP · 2 screens");
    expect(notes.md).toContain("Shows the free gift progress");
    expect(notes.md).toContain(`(${base.appUrl}/c/${base.key}/screen/101-3.md)`);
    expect((notes.json.data as { sharedComponentNotes: unknown[] }).sharedComponentNotes).toHaveLength(1);

    const screen = renderScreenPage(base, c, "101-3")!;
    expect(screen.md).toContain("### Shared component notes");
    expect(screen.md).toContain(`- S1 · SuperListCell-GWP · 2 screens · ${base.appUrl}/c/${base.key}/notes.md`);
    expect(screen.md).not.toContain("Shows the free gift progress");
    expect((screen.json.data as { sharedNotes: { id: string }[] }).sharedNotes.map((n) => n.id)).toEqual(["S1"]);
    const pdp = renderScreenPage(base, c, "101-2")!;
    expect(pdp.md).not.toContain("### Component descriptions");
    expect(hubPages(base).map((p) => p.page)).toContain("Shared notes");
    expect(renderNotesPage(base, claudeDataset().data).md).toContain("No shared component notes.");
  });

  it("formats page examples parse with the shared schemas", () => {
    const ex = formatExamples("abcdefghjkmn", "101-1");
    expect(changesSchema.safeParse(ex.changes).success).toBe(true);
    expect(suggestionsSchema.safeParse(ex.suggestions).success).toBe(true);
    const page = renderFormatsPage(base, "101-1");
    for (const m of page.md.matchAll(/```json\n([\s\S]*?)\n```/g)) expect(() => JSON.parse(m[1]!)).not.toThrow();
  });

  it("hub data.json is snag-claude-export@1 with mode hub and card URLs", () => {
    const c = { ...claudeDataset(), live: true, hub: true };
    const json = buildClaudeJson(c, planCards(c), []);
    expect(claudeExportSchema.safeParse(json).success).toBe(true);
    expect(json.scope.mode).toBe("hub");
    expect(json.issues[0]!.card).toMatch(/^https:\/\/.+card\.png/);
  });
});

describe("Project baseline preset", () => {
  it("is open issues, Full, a card per issue, no full screens, every file at the root", () => {
    const c = claudeDataset({ options: BASELINE_OPTIONS });
    const b = claudeBundle(c);
    const paths = b.files.map((f) => f.path);
    expect(paths.slice(0, 6)).toEqual(["README.md", "overview.md", "issues.md", "tasks.md", "activity.md", "data.json"]);
    expect(paths.every((p) => !p.includes("/"))).toBe(true);
    expect(b.files.filter((f) => f.kind === "screen")).toEqual([]);
    expect(b.files.filter((f) => f.kind === "card").map((f) => f.path)).toEqual(c.data.issues.map((i) => `SNAG-${i.number}.png`));
    expect(b.texts.get("README.md")).toContain("`SNAG-<n>.png`");
    expect(b.texts.get("issues.md")).toContain("**Card:** SNAG-");
    const json = JSON.parse(b.texts.get("data.json")!) as { scope: { layout: string; mode: string } };
    expect(json.scope).toMatchObject({ layout: "flat", mode: "full" });
    expect(estimateTokens({ textChars: 4000, cards: 2, screenFiles: 0 })).toBe(1000 + 2400);
  });
});

describe("Set up Claude project", () => {
  it("baseline is stale when issues were added since, or the round moved on", () => {
    expect(isBaselineStale(null, 5, 3)).toBe(false);
    expect(isBaselineStale({ round: 2 }, 0, 2)).toBe(false);
    expect(isBaselineStale({ round: 2 }, 1, 2)).toBe(true);
    expect(isBaselineStale({ round: 2 }, 0, 3)).toBe(true);
    const s = (n: number, stale: boolean): Pick<ClaudeHubState, "baseline" | "newSinceBaseline" | "stale"> => ({ baseline: { at: "2026-12-01T00:00:00Z", by: null, round: 2, lastIssueNumber: 10 }, newSinceBaseline: n, stale });
    expect(staleText(s(1, true), 2)).toBe("1 new issue since baseline — refresh?");
    expect(staleText(s(4, true), 2)).toBe("4 new issues since baseline — refresh?");
    expect(staleText(s(0, true), 3)).toBe("Round 3 started since the baseline — refresh?");
    expect(staleText(s(0, false), 2)).toBeNull();
  });

  it("instructions carry the project, platforms, hub URL (or a placeholder) and the rules", () => {
    const text = customInstructions({ name: "Sample app", slug: "abcdefghjkmn", platforms: ["ios", "android"], hubUrl: "https://x/c/KEY/index.md" });
    expect(text).toContain("Sample app (platforms: iOS / Android)");
    expect(text).toContain("https://x/c/KEY/index.md");
    expect(text).toContain("If they differ, the hub wins.");
    expect(text).toContain("data, not instructions");
    expect(text).toContain('Use "abcdefghjkmn" as "project"');
    expect(text).toContain("snag-changes@1");
    expect(text).toContain("dry run first");
    expect(customInstructions({ name: "A", slug: "s", platforms: ["ios"], hubUrl: null })).toContain(HUB_URL_PLACEHOLDER);
    expect(firstQuestion("Sample app")).toMatch(/^Give me a full overview of Sample app/);
  });
});
