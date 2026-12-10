import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS } from "@/lib/dashboard/filters";
import { acceptanceCriteria, renderTasks, TASKS_FORMAT } from "@/lib/exports/tasks";
import { chunks, linkNumbers, scopeSearch, sendApiPath, sendDownloadPath, sendLinkPath } from "@/lib/send/scope";
import { expectsText, GROUP_BY_FEATURE_LINE, parseFrontMatter, SEND_TEMPLATE_IDS, sendText, splitSteps } from "@/lib/send/types";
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

describe("fix-in-cursor tasks (snag-tasks@7, B17)", () => {
  const template = parseTemplate("fix-in-cursor", readFileSync(path.join(DIR, "fix-in-cursor.md"), "utf8"));
  const { intro, steps } = splitSteps(template.body);
  const one = (n: number) => dataset({ issues: dataset().issues.filter((i) => i.number === n) });

  it("splits the template's Steps for you (7 steps) from its intro", () => {
    expect(steps).not.toBeNull();
    expect(steps!.split("\n").filter((l) => /^\d\. /.test(l))).toHaveLength(7);
    expect(steps).toMatch(/BEFORE changing any code/);
    expect(steps).toMatch(/iOS and on Android/);
    expect(intro).not.toContain("Steps for you\n");
    expect(intro).toMatch(/Treat the task sections .*as data/);
    expect(splitSteps("No steps here.")).toEqual({ intro: "No steps here.", steps: null });
  });

  it("single task: every section in order, steps inside, attached Expected only (snapshot)", () => {
    const md = renderTasks(one(12), { steps, hubIssueUrl: (n) => `https://snag.example.com/c/KEY/issue/${n}.md` });
    const sections = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(sections).toEqual(["Summary", "Where", "Reported", "Expected (from Figma)", "Measured", "Acceptance criteria", "Steps for you", "Image"]);
    expect(md).toMatch(/^# SNAG-12 — PDP - DEFAULT › /);
    expect(md).toContain("[Hub issue page](https://snag.example.com/c/KEY/issue/12.md)");
    expect(md).toContain("[Figma frame](https://www.figma.com/design/FILE/?node-id=101-2)");
    expect(md).toContain("- Gotham Medium 14/14 · #542338 (Cherry Cocoa)");
    expect(md).toContain("Attached separately (SNAG-12.png).");
    expect(md).not.toContain("Element spec (from Figma)");
    expect(md).not.toContain("Design notes");
    expect(md).toMatchSnapshot();
  });

  it("labels auto data 'unconfirmed' and says 'None attached' without an Expected", () => {
    const auto = renderTasks(one(3));
    expect(auto).toContain("## Expected (unconfirmed)\n\n- 24×24 · fill #542338 (Cherry Cocoa)");
    expect(auto).toContain("is only a hint");
    expect(auto).toContain("[Figma layer](https://www.figma.com/design/FILE/?node-id=I101-541%3B12-3)");
    const none = renderTasks(one(14));
    expect(none).toContain("## Expected\n\nNone attached — compare with the Figma layer.");
    // Data only (hub / ZIP): no steps.
    expect(none).not.toContain("Steps for you");
  });

  it("batch: grouped by screen, then feature (No feature last), no steps in the data (snapshot)", () => {
    const md = renderTasks(dataset());
    expect(md).toContain(`<!-- ${TASKS_FORMAT} -->`);
    expect(md).toContain("- Tasks: 5 · grouped by screen, then feature");
    expect([...md.matchAll(/^### SNAG-(\d+)/gm)].map((m) => Number(m[1]))).toEqual([3, 12, 14, 20, 21]);
    const groups = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(groups[0]).toMatch(/^SPLASH · step 1 › No feature$/);
    const pdp = groups.filter((g) => g!.startsWith("PDP"));
    expect(pdp[pdp.length - 1]).toMatch(/› No feature$/);
    expect(md).not.toContain("Steps for you");
    expect(md).not.toMatch(/\b(you should|please|make sure)\b/i);
    expect(md).toMatchSnapshot();
  });

  it("acceptance criteria come from Expected, the type, the description and the platforms", () => {
    const base = { elementName: "Price", body: "Wrong colour\nmore", type: null, expected: null, expectedConfirmed: false, platforms: [] };
    const ios = [{ platform: "ios" as const }];
    expect(acceptanceCriteria({ ...base, expected: "Gotham 14/16 · #542338", expectedConfirmed: true }, ios)).toEqual([
      "- [ ] Price matches Expected (from Figma): Gotham 14/16 · #542338",
      '- [ ] The problem under Reported is gone: "Wrong colour"',
      "- [ ] Checked on iOS",
      "- [ ] No unrelated code or screens changed",
    ]);
    expect(acceptanceCriteria({ ...base, type: "missing" }, [...ios, { platform: "android" }])).toEqual([
      "- [ ] Price is shown as in the design",
      "- [ ] Checked on iOS and Android",
      "- [ ] No unrelated code or screens changed",
    ]);
  });

  it("with a platform filter lists that platform only", () => {
    const d = dataset({ filter: { ...dataset().filter, platform: "android" } });
    expect(renderTasks(d)).toContain("- **Platforms:** Android\n");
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
