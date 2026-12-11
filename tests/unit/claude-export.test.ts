import { describe, expect, it } from "vitest";
import { claudeExportSchema } from "@shared/claude-export-schema";
import { activityLine, renderActivity } from "@/lib/claude/activity";
import { bundleEstimate, claudeBundle, claudeZipName, renderLiveMarkdown } from "@/lib/claude/bundle";
import { changedSince, resolveSince } from "@/lib/claude/changes-since";
import { buildClaudeJson } from "@/lib/claude/data-json";
import {
  CARD_BYTES,
  estimateBytes,
  estimateClaude,
  estimateText,
  estimateTokens,
  estimateWarnings,
  SCREEN_FILE_BYTES,
  TEXT_ZIP_RATIO,
  TOKENS_PER_IMAGE,
  WARN_BYTES,
  WARN_TOKENS,
} from "@/lib/claude/estimate";
import { claudeOptionsParams, parseClaudeOptions, presetSettings, wantsCard } from "@/lib/claude/options";
import { HEADLINE_ROWS, renderOverview } from "@/lib/claude/overview";
import { claudeExportSearch, scopeFilters } from "@/lib/claude/scope";
import { DEFAULT_FILTERS } from "@/lib/dashboard/filters";
import { computeStats } from "@/server/stats";
import { activity, claudeDataset, statsInput } from "./claude-fixture";
import { screens as fixtureScreens } from "./export-fixture";

/** Export for Claude (SPEC §9.2, PACKAGE-FORMAT §5): pure renderers, data.json, estimate, presets, "changes since". */

const text = (name: string, c = claudeDataset()) => claudeBundle(c).texts.get(name)!;

describe("ZIP contents", () => {
  it("has the six text files in order, then one card per issue", () => {
    const b = claudeBundle(claudeDataset());
    expect([...b.texts.keys()]).toEqual(["README.md", "overview.md", "issues.md", "tasks.md", "activity.md", "data.json"]);
    expect(b.files.filter((f) => f.kind === "card").map((f) => f.path)).toEqual([3, 12, 14, 20, 21].map((n) => `images/issues/SNAG-${n}.png`));
  });

  it("tasks.md is data-only Fix with Venn proposal tasks (B19): no Task steps, duplicates left out", () => {
    const c = claudeDataset();
    const tasks = claudeBundle(c).texts.get("tasks.md")!;
    expect(tasks).toContain("<!-- snag-tasks@8 -->");
    expect(tasks).toContain("Store: not set");
    expect(tasks).not.toContain("Task, for each issue:");
    expect(tasks).not.toContain("Write back");
    expect(tasks).toMatch(/^ {2}Snagboard issue: https:/m);
    for (const i of c.data.issues) {
      if (i.duplicateOf === null) expect(tasks).toContain(`- SNAG-${i.number} · `);
      else expect(tasks).not.toContain(`- SNAG-${i.number} · `);
    }
  });

  it("never lists the same file twice", () => {
    const b = claudeBundle(claudeDataset({ options: { screens: true } }));
    const paths = b.files.map((f) => f.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.filter((p) => p.startsWith("images/screens/")).length).toBeGreaterThan(0);
  });

  it("full screens: only screens with issues in scope, named <key>-<platform>[-k]", () => {
    const b = claudeBundle(claudeDataset({ options: { screens: true } }));
    const screens = b.files.filter((f) => f.kind === "screen");
    for (const f of screens) expect(f.path).toMatch(/^images\/screens\/101-[123]-(ios|android)(-\d+)?\.png$/);
    // The CART is 4228 px tall: split into several files.
    expect(screens.filter((f) => f.screen === "101-3").length).toBeGreaterThan(1);
  });

  it("is named snagboard-<project>-<yyyymmdd-hhmm>.zip (UTC)", () => {
    expect(claudeZipName("Sample app — App Design", new Date("2026-12-07T09:05:00Z"))).toBe("snagboard-sample-app-app-design-20261207-0905.zip");
  });
});

describe("issues.md", () => {
  it("puts the card file right under each issue heading", () => {
    const md = text("issues.md");
    const lines = md.split("\n");
    const headings = lines.map((l, i) => [l, i] as const).filter(([l]) => l.startsWith("#### SNAG-"));
    expect(headings).toHaveLength(5);
    for (const [h, i] of headings) {
      const n = /SNAG-(\d+)/.exec(h)![1];
      expect(lines[i + 1]).toBe(`- **Card:** images/issues/SNAG-${n}.png`);
    }
  });

  it("groups category → screen → issue and shows duplicates", () => {
    const md = text("issues.md");
    expect(md.indexOf("## onboarding")).toBeLessThan(md.indexOf("## pdp (product display page)"));
    expect(md).toContain("### CART · screen 101-3 · step 3");
    expect(md).toContain("- **Duplicates:** SNAG-21");
    expect(md).toContain("- **Duplicate of:** SNAG-20");
  });

  it("Compact: shorter, cards only for P1/P2", () => {
    const c = claudeDataset({ options: { mode: "compact" } });
    const md = text("issues.md", c);
    expect(md.length).toBeLessThan(text("issues.md").length);
    expect(md).toContain("- **Card:** none (compact: P3)");
    expect(md).not.toContain("SNAG-3.png");
    expect(claudeBundle(c).files.filter((f) => f.kind === "card")).toHaveLength(4);
    expect(wantsCard({ mode: "compact", cards: true }, "P3")).toBe(false);
    expect(wantsCard({ mode: "compact", cards: true }, "P2")).toBe(true);
    expect(wantsCard({ mode: "full", cards: false }, "P1")).toBe(false);
  });

  it("Cards off: no images, the Card line says so", () => {
    const c = claudeDataset({ options: { cards: false } });
    expect(claudeBundle(c).files.every((f) => f.kind === "text")).toBe(true);
    expect(text("issues.md", c)).toContain("- **Card:** none (cards off)");
  });
});

describe("data.json (snag-claude-export@1)", () => {
  it("validates against the zod schema, with cards and duplicates", () => {
    const c = claudeDataset();
    const b = claudeBundle(c);
    const json: unknown = JSON.parse(b.texts.get("data.json")!);
    const parsed = claudeExportSchema.parse(json);
    expect(parsed.issues.find((i) => i.number === 21)).toMatchObject({ duplicateOf: 20, card: "images/issues/SNAG-21.png" });
    expect(parsed.issues.find((i) => i.number === 20)?.duplicates).toEqual([21]);
    expect(parsed.files.map((f) => f.path)).toEqual(b.files.map((f) => f.path));
    expect(parsed.activity[0]).toMatchObject({ source: "claude", note: "Triage of round 2", text: "marked duplicate of SNAG-20" });
    expect(parsed.stats.counts).toEqual(c.stats.counts);
  });

  it("the live JSON validates too and uses card URLs, no compare tiles", () => {
    const c = claudeDataset({ live: true, options: { mode: "compact" } });
    const json = buildClaudeJson(c);
    expect(claudeExportSchema.safeParse(json).success).toBe(true);
    expect(json.scope.mode).toBe("live");
    for (const i of json.issues) expect(i.card ?? "").toMatch(/^https:\/\/snag\.example\.com\/api\/p\/abc234defghj\/issues\/\d+\/card\.png/);
    expect(JSON.stringify(json)).not.toContain("compare.png");
  });
});

describe("live link (claude.md)", () => {
  const md = renderLiveMarkdown(claudeDataset({ live: true, options: { mode: "compact" } }));

  it("joins README, overview, compact issues and activity", () => {
    expect(md).toContain("<!-- snag-claude-export@1 -->");
    expect(md).toContain("<!-- snag-claude-overview@1 -->");
    expect(md).toContain("<!-- snag-claude-issues@1 -->");
    expect(md).toContain("<!-- snag-claude-activity@1 -->");
    expect(md).not.toContain("## Files");
  });

  it("links one absolute card URL per issue and no screen images", () => {
    const cards = [...md.matchAll(/- \*\*Card:\*\* (\S+)/g)].map((m) => m[1]);
    expect(cards).toHaveLength(5);
    for (const u of cards) expect(u).toMatch(/^https:\/\/snag\.example\.com\/api\/p\/abc234defghj\/issues\/\d+\/card\.png\?platform=(ios|android)$/);
    expect(md).not.toMatch(/compare\.png|images\/screens\//);
  });
});

describe("overview.md = the dashboard's numbers", () => {
  const c = claudeDataset();
  const dashboard = computeStats(statsInput(c.data)); // what the dashboard renders for the same rows
  const md = renderOverview(c);
  const row = (label: string) => md.split("\n").find((l) => l.startsWith(`| ${label} |`))!;
  const cells = (label: string) => row(label).split("|").slice(2, -1).map((v) => v.trim());

  it("headline rows: All + per platform", () => {
    expect(c.stats).toEqual(dashboard);
    for (const [key, label] of HEADLINE_ROWS) {
      expect(cells(label), label).toEqual([dashboard.counts[key], dashboard.byPlatform.ios![key], dashboard.byPlatform.android![key]].map(String));
    }
    expect(md).toContain(`Duplicates (not counted): ${dashboard.duplicates}`);
    expect(dashboard.duplicates).toBe(1);
  });

  it("platform × severity, assignee, rounds and top screens", () => {
    const sev = dashboard.openByPlatformSeverity.ios!;
    expect(cells("iOS").slice(0, 3)).toEqual([sev.P1, sev.P2, sev.P3].map(String));
    for (const a of dashboard.byAssignee) expect(cells(a.name ?? "Unassigned")).toEqual([String(a.open)]);
    for (const r of dashboard.perRound) {
      const label = r.round === dashboard.round ? `${r.round} (current)` : String(r.round);
      expect(cells(label)).toEqual([r.opened, r.resolved, r.persisting].map(String));
    }
    expect(dashboard.topScreens.length).toBeLessThanOrEqual(10);
    for (const s of dashboard.topScreens) expect(md).toContain(`| ${s.key} | ${s.open} |`);
  });

  it("the duplicate is left out of open (21 is open on iOS but not counted)", () => {
    const withoutDup = computeStats({ ...statsInput(c.data), issues: statsInput(c.data).issues.filter((i) => i.number !== 21) });
    expect(dashboard.counts).toEqual(withoutDup.counts);
  });
});

describe("activity.md", () => {
  it("newest first, grouped by UTC day, Claude batches with their note", () => {
    const md = renderActivity(claudeDataset());
    expect(md.indexOf("## 2026-12-03")).toBeLessThan(md.indexOf("## 2026-12-02"));
    expect(md).toContain('- 14:19 · Anna · SNAG-21 · marked duplicate of SNAG-20 · via Claude ("Triage of round 2")');
    expect(md).toContain("- 09:00 · Ben · SNAG-12 · Android: open → resolved");
    expect(activityLine(activity[3]!)).toBe("- 10:00 · Anna · PDP - DEFAULT · iOS build shot added (round 2)");
  });
});

describe("estimate (SPEC §9.2)", () => {
  it("tokens = ceil(chars / 4) + 1,200 per image; bytes = text × 0.35 + cards + screen files", () => {
    expect(estimateTokens({ textChars: 10, cards: 2, screenFiles: 1 })).toBe(3 + 3 * TOKENS_PER_IMAGE);
    expect(estimateBytes({ textBytes: 1000, cards: 2, screenFiles: 1 })).toBe(Math.round(1000 * TEXT_ZIP_RATIO) + 2 * CARD_BYTES + SCREEN_FILE_BYTES);
  });

  it("warns above 25 MB or 150k tokens", () => {
    expect(estimateWarnings(WARN_TOKENS, WARN_BYTES)).toEqual([]);
    expect(estimateWarnings(WARN_TOKENS + 1, 0)).toHaveLength(1);
    expect(estimateWarnings(0, WARN_BYTES + 1)).toHaveLength(1);
  });

  it("counts the bundle's real text and images", () => {
    const c = claudeDataset();
    const b = claudeBundle(c);
    const chars = [...b.texts.values()].reduce((n, t) => n + t.length, 0);
    const e = bundleEstimate(c, b);
    expect(e.tokens).toBe(Math.ceil(chars / 4) + 5 * TOKENS_PER_IMAGE);
    expect(e).toMatchObject({ cards: 5, screenFiles: 0, issues: 5 });
    expect(estimateText(e)).toMatch(/^≈ [\d,]+ tokens · 5 issue cards · 0 screens · ≈ [\d.]+ MB$/);
    expect(estimateText(estimateClaude({ textChars: 4000, textBytes: 4000, cards: 1, screenFiles: 0, screens: 0, issues: 1 }))).toMatch(/^≈ 2,000 tokens · 1 issue card · 0 screens/);
  });

  it("a typical round report stays under ~50k tokens", () => {
    // 40 issues with cards: the text of 40 issues ≈ 40 × 900 chars plus the fixed files.
    const e = estimateClaude({ textChars: 40 * 900 + 20_000, textBytes: 56_000, cards: 40, screenFiles: 0, screens: 0, issues: 40 });
    expect(e.tokens).toBeLessThan(50_000 + 14_000);
  });
});

describe("presets and options", () => {
  it("Triage = open + Compact; Round report = all since this round; Full archive = everything", () => {
    expect(presetSettings("triage", 3)).toEqual({ status: "open", options: { mode: "compact", since: null, cards: true, screens: false } });
    expect(presetSettings("round", 3)).toEqual({ status: "all", options: { mode: "since", since: { kind: "round", round: 3 }, cards: true, screens: false } });
    expect(presetSettings("archive", 3)).toEqual({ status: "all", options: { mode: "full", since: null, cards: true, screens: true } });
  });

  it("round-trips through the query string; Compact never has screens", () => {
    const o = presetSettings("round", 2).options;
    expect(parseClaudeOptions(claudeOptionsParams(o))).toEqual(o);
    expect(parseClaudeOptions(new URLSearchParams("mode=compact&screens=1")).screens).toBe(false);
    expect(() => parseClaudeOptions(new URLSearchParams("mode=since"))).toThrow(/since/);
    expect(() => parseClaudeOptions(new URLSearchParams("mode=weird"))).toThrow(/mode/);
    expect(claudeExportSearch({ ...DEFAULT_FILTERS, platform: "ios" }, o)).toBe("?platform=ios&status=open&mode=since&sinceRound=2");
  });

  it("scope → filters", () => {
    expect(scopeFilters({ kind: "mine", name: "Ben" }, "all", null)).toMatchObject({ assignee: "Ben", status: "all" });
    expect(scopeFilters({ kind: "category", key: "c2" }, "open", null)).toMatchObject({ category: "c2", status: "open" });
    const current = { ...DEFAULT_FILTERS, severity: "P1" as const, status: "all" as const };
    expect(scopeFilters({ kind: "filters" }, "open", current)).toMatchObject({ severity: "P1", status: "all" });
  });
});

describe("changes since", () => {
  const starts = [new Date("2026-11-01T00:00:00Z"), new Date("2026-12-01T00:00:00Z")];

  it("resolves the window: last export, a round, a date", () => {
    expect(resolveSince({ mode: "since_last", since: null }, { lastClaudeExportAt: null, roundStarts: starts })).toEqual({ since: null, note: expect.stringMatching(/No earlier Claude export/) });
    expect(resolveSince({ mode: "since_last", since: null }, { lastClaudeExportAt: starts[1]!, roundStarts: starts }).since?.at).toBe("2026-12-01T00:00:00.000Z");
    expect(resolveSince({ mode: "since", since: { kind: "round", round: 2 } }, { lastClaudeExportAt: null, roundStarts: starts })).toMatchObject({ since: { at: "2026-12-01T00:00:00.000Z" }, note: null });
    expect(resolveSince({ mode: "since", since: { kind: "round", round: 5 } }, { lastClaudeExportAt: null, roundStarts: starts }).note).toMatch(/Round 5 hasn't started/);
    expect(resolveSince({ mode: "full", since: null }, { lastClaudeExportAt: starts[1]!, roundStarts: starts })).toEqual({ since: null, note: null });
  });

  it("keeps issues created or touched since then", () => {
    const issues = [
      { number: 1, createdAt: "2026-11-02T00:00:00Z" },
      { number: 2, createdAt: "2026-12-02T00:00:00Z" },
      { number: 3, createdAt: "2026-11-03T00:00:00Z" },
    ];
    const events = [
      { issue: 3, at: "2026-12-05T00:00:00Z" },
      { issue: 1, at: "2026-11-20T00:00:00Z" },
      { issue: null, at: "2026-12-05T00:00:00Z" },
    ];
    expect(changedSince(issues, events, "2026-12-01T00:00:00Z")).toEqual([2, 3]);
    expect(changedSince(issues, events, "2026-10-01T00:00:00Z")).toEqual([1, 2, 3]);
  });
});

describe("design notes (B15, SPEC §9.2)", () => {
  it("issues.md lists the screen's notes under its heading; Compact keeps 5 × 200 characters", () => {
    const md = text("issues.md");
    const at = md.indexOf("### PDP - DEFAULT");
    const block = md.slice(at, md.indexOf("#### SNAG-", at));
    expect(block).toContain("- **Design notes:**");
    expect(block).toContain("  - Heading: pdp (product display page)");
    expect(block).toContain("  - Note: Sale price: the price turns red and shows the old price. / Old price is struck through.");
    expect(block).toContain("  - Comment (Ben, 2026-12-01, resolved): Is this copy final? — Reply (Aimee): yes");
    expect(block).toContain(`  - Note: ${"x".repeat(300)}`);
    expect(md.match(/\*\*Design notes:\*\*/g)).toHaveLength(1);

    const compact = text("issues.md", claudeDataset({ options: { mode: "compact" } }));
    expect(compact).toContain("  - + 1 more");
    expect(compact).not.toContain("x".repeat(200));
    expect(text("issues.md")).not.toMatch(/### SPLASH[^\n]*\n\n- \*\*Design notes/);
  });

  it("data.json screens carry designContext (null without notes) and validate", () => {
    const json = buildClaudeJson(claudeDataset());
    expect(claudeExportSchema.safeParse(json).success).toBe(true);
    const pdp = json.screens.find((s) => s.key === "101-2")!;
    expect(pdp.designContext?.items.map((i) => i.source)).toEqual(["label", "note", "annotation", "component", "comment", "note"]);
    expect(json.screens.find((s) => s.key === "101-1")!.designContext).toBeNull();
  });
  it("shows a component description shared by 2+ screens once, and references it per screen", () => {
    const gwp = { source: "component" as const, text: "Shows the free gift progress", nodeId: "I101:9;12:3", nodeName: "SuperListCell-GWP" };
    const cart = { section: null, heading: "cart", items: [{ source: "category_note" as const, text: "Editable via Support", nodeId: "101:700", nodeName: "Note" }, gwp] };
    const c = claudeDataset({ data: { screens: fixtureScreens.map((x) => (x.key === "101-3" ? { ...x, designContext: cart } : x)) } });
    const md = text("issues.md", c);
    expect(md.match(/## Shared component notes/g)).toHaveLength(1);
    expect(md).toContain("- **S1** · SuperListCell-GWP · 2 screens: Shows the free gift progress");
    expect(md.match(/Shows the free gift progress/g)).toHaveLength(1);
    expect(md).toContain("  - Shared component notes: S1 (SuperListCell-GWP)");
    expect(md).toContain("  - Category note: Editable via Support");

    const json = buildClaudeJson(c);
    expect(claudeExportSchema.safeParse(json).success).toBe(true);
    expect(json.sharedComponentNotes).toEqual([{ id: "S1", componentName: "SuperListCell-GWP", text: "Shows the free gift progress", nodeId: "I101:540;12:3", screens: ["101-2", "101-3"] }]);
    const cartJson = json.screens.find((x) => x.key === "101-3")!;
    expect(cartJson.sharedNotes).toEqual(["S1"]);
    expect(cartJson.designContext?.items.map((i) => i.source)).toEqual(["category_note"]);
    expect(buildClaudeJson(claudeDataset()).sharedComponentNotes).toEqual([]);
  });
});
