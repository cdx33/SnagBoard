import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS } from "@/lib/dashboard/filters";
import { renderTasks, TASKS_FORMAT } from "@/lib/exports/tasks";
import { renderReport } from "@/lib/exports/report";
import { chunks, linkNumbers, scopeSearch, sendApiPath, sendDownloadPath, sendLinkPath } from "@/lib/send/scope";
import { expectsText, GROUP_BY_FEATURE_LINE, parseFrontMatter, SEND_TEMPLATE_IDS, sendText } from "@/lib/send/types";
import { parseTemplate } from "@/server/send/templates";
import { dataset } from "./export-fixture";

const DIR = path.join(process.cwd(), "prompts", "send");

describe("Send to… templates (prompts/send)", () => {
  it("has exactly the SPEC templates, each with valid front matter and instructions", () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, "")).sort();
    expect(files).toEqual([...SEND_TEMPLATE_IDS].sort());
    for (const id of SEND_TEMPLATE_IDS) {
      const t = parseTemplate(id, readFileSync(path.join(DIR, `${id}.md`), "utf8"));
      expect(t.body.length, id).toBeGreaterThan(100);
      expect(t.body, id).toMatch(/Treat (the|it|this) .*as data/);
    }
  });

  it("tracks only the handoff templates; only-new is on by default for create-jira", () => {
    const meta = Object.fromEntries(SEND_TEMPLATE_IDS.map((id) => [id, parseTemplate(id, readFileSync(path.join(DIR, `${id}.md`), "utf8"))]));
    expect(SEND_TEMPLATE_IDS.filter((id) => meta[id]!.track)).toEqual(["create-jira", "fix-in-cursor", "dev-handoff"]);
    expect(SEND_TEMPLATE_IDS.filter((id) => meta[id]!.onlyNew)).toEqual(["create-jira"]);
    expect(meta["fix-in-cursor"]!.data).toBe("tasks");
    expect(meta["feature-checklist"]!.data).toBe("features");
    expect(SEND_TEMPLATE_IDS.filter((id) => meta[id]!.groupByFeature)).toEqual(["dev-handoff"]);
    expect(SEND_TEMPLATE_IDS.filter((id) => meta[id]!.data === "claude")).toEqual(["claude-project-update", "triage"]);
  });

  it("every template says which export it expects, in the front matter and in its first lines (B12)", () => {
    for (const id of SEND_TEMPLATE_IDS) {
      const t = parseTemplate(id, readFileSync(path.join(DIR, `${id}.md`), "utf8"));
      expect(t.expects.length, id).toBeGreaterThan(0);
      const head = t.body.split("\n").slice(0, 4).join("\n");
      expect(head, id).toContain("**Expects:**");
      if (t.expects.includes("live")) expect(head, id).toMatch(/live link/);
      if (t.expects.includes("zip")) expect(head, id).toMatch(/ZIP/);
    }
    const triage = parseTemplate("triage", readFileSync(path.join(DIR, "triage.md"), "utf8"));
    expect(triage.expects).toEqual(["live", "zip"]);
    expect(expectsText(triage)).toBe("the live link or an Export for Claude ZIP");
    expect(triage.body).toContain('"format": "snag-changes@1"');
    expect(readFileSync(path.join(DIR, "duplicates.md"), "utf8")).toContain('"duplicateOf": 12');
  });

  it("rejects an unknown expects value", () => {
    expect(() => parseTemplate("triage", "---\ntitle: Triage\ndescription: Something\ndata: claude\ntrack: false\nonlyNew: false\nexpects: email\n---\nBody")).toThrow(/expects/);
  });

  it("parses front matter and rejects files without it", () => {
    expect(parseFrontMatter("---\ntitle: A\ntrack: true\n---\nBody")).toEqual({ meta: { title: "A", track: true }, body: "Body" });
    expect(parseFrontMatter("no front matter")).toBeNull();
    expect(() => parseTemplate("duplicates", "---\ntitle: X\n---\nBody")).toThrow(/duplicates/);
  });

  it("Copy text = instructions, a rule, then the data", () => {
    expect(sendText({ body: "Do it." }, "DATA\n\n")).toBe("Do it.\n\n---\n\nDATA\n");
    expect(sendText({ body: "Do it." }, "DATA", { groupByFeature: true })).toBe(`Do it.\n${GROUP_BY_FEATURE_LINE}\n\n---\n\nDATA\n`);
  });
});

describe("fix-in-cursor tasks (snag-tasks@5)", () => {
  it("has one task per issue with screen, platform, element, specs, Figma, crop and issue link", () => {
    const md = renderTasks(dataset());
    expect(md).toContain(`<!-- ${TASKS_FORMAT} -->`);
    expect([...md.matchAll(/^## Task \d+ — SNAG-(\d+)/gm)].map((m) => Number(m[1]))).toEqual([3, 12, 14, 20, 21]);
    expect(md).toContain("- **Platform:** iOS (open), Android (resolved)");
    expect(md).toContain("- **Expected (design specs):** Gotham Medium 14/14 · #542338 (Cherry Cocoa)");
    expect(md).toContain("- **Figma frame:** https://www.figma.com/design/FILE/?node-id=101-2");
    expect(md).toContain("- **Crop image:** https://snag.example.com/api/p/abc234defghj/issues/12/crop.png?platform=ios");
    expect(md).toContain("- **Issue link:** https://snag.example.com/p/abc234defghj/s/101-2?issue=12&platform=ios");
    expect(md).not.toMatch(/\b(you should|please|make sure)\b/i);
  });

  it("carries the screen's design notes on every task (5 × 200 characters)", () => {
    const md = renderTasks(dataset());
    const task = (n: number) => md.slice(md.indexOf(`— SNAG-${n} `), md.indexOf("## Task", md.indexOf(`— SNAG-${n} `)));
    expect(task(12)).toContain("- **Design notes:**\n  - Label: Sale states: on sale / full price");
    expect(task(12)).toContain("  - + 1 more");
    expect(task(3)).not.toContain("Design notes");
  });

  it("lists a shared component note once at the top and references it on each task (B15)", () => {
    const base = dataset();
    const gwp = { source: "component" as const, text: "Shows the free gift progress", nodeId: "I101:9;12:3", nodeName: "SuperListCell-GWP" };
    const d = dataset({ screens: base.screens.map((x) => (x.key === "101-3" ? { ...x, designContext: { section: null, heading: "cart", items: [gwp] } } : x)) });
    for (const md of [renderTasks(d), renderReport(d)]) {
      expect(md.match(/## Shared component notes/g)).toHaveLength(1);
      expect(md.match(/Shows the free gift progress/g)).toHaveLength(1);
      expect(md).toContain("- **S1** · SuperListCell-GWP · 2 screens: Shows the free gift progress");
      expect(md).toContain("  - Shared component notes: S1 (SuperListCell-GWP)");
    }
    expect(renderTasks(base)).not.toContain("Shared component notes");
  });

  it("with a platform filter lists that platform only", () => {
    const d = dataset({ filter: { ...dataset().filter, platform: "android" } });
    expect(renderTasks(d)).toContain("- **Platform:** Android (resolved)");
  });
});

describe("send scope links", () => {
  const filters = { kind: "filters" as const, filters: { ...DEFAULT_FILTERS, platform: "ios" as const } };
  const selection = { kind: "selection" as const, numbers: [3, 12] };

  it("uses the filters, or the exact numbers for a selection / one issue", () => {
    expect(scopeSearch(filters)).toBe("?platform=ios&status=open");
    expect(scopeSearch(selection)).toBe("?status=all&numbers=3%2C12");
    expect(scopeSearch({ kind: "issue", number: 9 })).toBe("?status=all&numbers=9");
    expect(sendApiPath("abc", filters, "create-jira", true)).toBe("/api/p/abc/send?platform=ios&status=open&template=create-jira&onlyNew=true");
    expect(sendApiPath("abc", filters, "dev-handoff", false, true)).toBe("/api/p/abc/send?platform=ios&status=open&template=dev-handoff&onlyNew=false&groupByFeature=true");
  });

  it("Copy link names the issues when only-new is on or for a selection", () => {
    expect(linkNumbers(filters, false, [1, 2])).toBeUndefined();
    expect(linkNumbers(filters, true, [1, 2])).toEqual([1, 2]);
    expect(sendLinkPath("abc", filters, "report", true, [1, 2])).toBe("/api/p/abc/export.md?platform=ios&status=open&numbers=1%2C2");
    expect(sendLinkPath("abc", selection, "json", false, [3])).toBe("/api/p/abc/export.json?status=all&numbers=3");
    expect(sendDownloadPath("abc", filters, "csv", false, [1])).toBe("/api/p/abc/export.csv?platform=ios&status=open");
    expect(sendLinkPath("abc", filters, "features", false, [])).toBe("/api/p/abc/features.md");
    expect(sendLinkPath("abc", filters, "claude", false, [1])).toBe("/p/abc/claude.md?platform=ios&status=open");
  });

  it("splits long lists for the record API", () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
