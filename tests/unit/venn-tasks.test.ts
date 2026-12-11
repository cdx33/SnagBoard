import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Platform } from "@shared/constants";
import { detectPasteFormat } from "@shared/changes-schema";
import type { VisualFacts } from "@shared/visual-facts";
import { initialPlatform, parseProposalLinks, type VennPlatformChoice } from "@shared/venn";
import { cardPlatformFor, doneWhen, parseVennWording, platformDifference, renderTaskData, renderTasks, taskPlatforms, TASKS_FORMAT, type TaskOptions } from "@/lib/exports/tasks";
import type { ExportIssue } from "@/lib/exports/types";
import { parseVennOptions, vennSearch } from "@/lib/send/venn-options";
import { parseTemplate } from "@/server/send/templates";
import { tasksText } from "@/server/send/sends";
import { APP, dataset } from "./export-fixture";

/** B19 — Fix with Venn proposal tasks (snag-tasks@8, SPEC §9.1). */

const TEMPLATE = parseTemplate("fix-with-venn-proposal", readFileSync(path.join(process.cwd(), "prompts", "send", "fix-with-venn-proposal.md"), "utf8"));
const wording = parseVennWording(TEMPLATE.body);
const base = dataset();
const STORE = "sculpted-uat";
const facts = (hex: string): NonNullable<VisualFacts["ios"]> => ({
  at: "2026-12-03T10:00:00.000Z",
  buildShotId: "shot-1",
  mapped: true,
  colour: { sampled: hex, dominant: "#FFFFFF", ink: hex, expected: "#542338", deltaE: 18.2, match: false },
  size: null,
  offset: null,
});
/** Issue 12 with facts on both platforms: iOS open, Android resolved. */
const withFacts = base.issues.map((i) => (i.number === 12 ? { ...i, visualFacts: { v: 1, ios: facts("#3A3A3A"), android: facts("#111111") } } : i));
const d = dataset({ issues: withFacts, project: { ...base.project, vennStoreKey: STORE, vennCompareStores: ["other-uat", "third-uat"] } });
const one = (n: number, over: Partial<ExportIssue> = {}) => ({ ...d, issues: d.issues.filter((i) => i.number === n).map((i) => ({ ...i, ...over })) });
const handoff = { ...d, issues: d.issues.filter((i) => i.duplicateOf === null) };
const opts = (o: Partial<TaskOptions> = {}): TaskOptions => ({ wording, store: STORE, ...o });

/** Every combination of the four remembered options. */
const COMBOS = [false, true].flatMap((figmaLink) =>
  [false, true].flatMap((issueLink) => [false, true].flatMap((compare) => [false, true].map((submit) => ({ figmaLink, issueLink, compare, submit })))),
);
const comboName = (c: (typeof COMBOS)[number]) => `figma=${+c.figmaLink} issue=${+c.issueLink} compare=${+c.compare} submit=${+c.submit}`;
const comboOpts = (c: (typeof COMBOS)[number], platform?: VennPlatformChoice) =>
  opts({ figmaLink: c.figmaLink, issueLink: c.issueLink, compare: c.compare ? ["other-uat", "third-uat"] : [], submit: c.submit, platform });

describe("template wording (prompts/send/fix-with-venn-proposal.md)", () => {
  it("has the Task, submit, compare, batch and write-back sections", () => {
    expect(wording.task.split("\n").filter((l) => /^\d\. /.test(l))).toHaveLength(3);
    expect(wording.task).toContain("read-only");
    expect(wording.task).toContain("DRAFT UAT proposal");
    expect(wording.task).toContain("isn't config-fixable");
    expect(wording.submitOff).toBe("Create a draft and wait for my OK.");
    expect(wording.submitOn).toBe("Then submit_proposal and give me the review URL.");
    expect(wording.compare).toBe("Before proposing, check how {stores} configure this (compare_stores/get_document) and follow their pattern.");
    expect(wording.batch).toContain("one proposal per screen or theme change");
    expect(wording.writeBack).toBe("SNAG-{n} → proposal <review URL>");
  });
});

describe("single task (snag-tasks@8)", () => {
  for (const c of COMBOS) {
    it(`snapshot · ${comboName(c)}`, () => {
      const md = renderTasks(one(12), comboOpts(c, "ios"));
      expect(md).toMatchSnapshot();
      expect(md.trimEnd().split("\n").length).toBeLessThanOrEqual(c.figmaLink && c.issueLink && c.compare ? 19 : 18);
      expect(md.includes("Figma layer:") || md.includes("Figma frame:")).toBe(c.figmaLink);
      expect(md.includes("Snagboard issue:")).toBe(c.issueLink);
      expect(md.includes("compare_stores/get_document")).toBe(c.compare);
      if (c.compare) expect(md).toContain("check how other-uat, third-uat configure this");
      expect(md).toContain(c.submit ? "Then submit_proposal and give me the review URL." : "Create a draft and wait for my OK.");
      if (!c.figmaLink && !c.issueLink) expect(md).not.toMatch(/https?:\/\//);
    });
  }

  it("starts with the header and the store, ends with Done when and the write-back line", () => {
    const lines = renderTasks(one(12), opts({ platform: "ios" })).trimEnd().split("\n");
    expect(lines[0]).toBe("SNAG-12 · P2 · iOS · PDP - DEFAULT (Default) › Price");
    expect(lines[1]).toBe("Store: sculpted-uat (Venn MCP)");
    expect(lines).toContain("Expected (from Figma): Gotham Medium 14/14 · #542338 (Cherry Cocoa)");
    expect(lines.at(-2)).toBe("Done when: Price on PDP - DEFAULT (Default) matches Gotham Medium 14/14 · #542338 (Cherry Cocoa) on iOS.");
    expect(lines.at(-1)).toBe("Write back: SNAG-12 → proposal <review URL>");
  });

  it("without a store asks which one", () => {
    const md = renderTasks(one(12), opts({ store: null, platform: "ios" }));
    expect(md).toContain("Store: not set — ask me which UAT store before reading config (Venn MCP)");
    expect(md).toContain("1. Investigate read-only where this comes from in the UAT store config:");
  });

  it("labels auto Expected 'unconfirmed', falls back to the Figma spec as 'reference', or leaves Expected out", () => {
    expect(renderTasks(one(3), opts())).toContain("Expected (unconfirmed): 24×24 · fill #542338 (Cherry Cocoa)");
    const ref = renderTasks(one(3, { expected: null, expectedSpecs: null, autoData: null }), opts());
    expect(ref).toContain("Reference (Figma spec): 24×24 · fill #542338 (Cherry Cocoa) · component Icon/Logo (Size=24)");
    expect(ref).toContain("Done when: Logo on SPLASH matches the Figma reference (24×24 · fill #542338 (Cherry Cocoa) · component Icon/Logo (Size=24)) on iOS.");
    const none = renderTasks(one(14), opts());
    expect(none).not.toMatch(/^(Expected|Reference)/m);
    expect(none).toContain("Element: Title, \"Hero\"");
  });

  it("element = path + kind when the issue has a node", () => {
    expect(renderTasks(one(3), opts())).toContain("Element: Header › Logo (icon · 24×24)");
  });
});

describe("platform-specific task text", () => {
  it("Android: Problem names the difference, Measured from the Android shot, Done when on Android", () => {
    const md = renderTasks(one(12), opts({ platform: "android" }));
    expect(md).toMatch(/^SNAG-12 · P2 · Android · /);
    expect(md).toContain("Also open on iOS.");
    expect(md).toContain("Measured (Android): colour #111111 vs expected #542338");
    expect(md).not.toContain("Measured (iOS)");
    expect(md).toContain("on Android.\n");
    expect(md).toContain("custom pages — Android settings where the config is platform-specific.");
  });

  it("iOS: 'Android is fine' when it was resolved there; iOS facts only", () => {
    const md = renderTasks(one(12), opts({ platform: "ios" }));
    expect(md).toContain("Problem [Colour]: Price shows in black in the app; design uses Cherry Cocoa. Android is fine.");
    expect(md).toContain("Measured (iOS): colour #3A3A3A");
    expect(md).not.toContain("Measured (Android)");
    expect(md).toContain("custom pages — iOS settings where the config is platform-specific.");
  });

  it("Both: both platforms in the header, both Measured lines, no difference, no platform scope", () => {
    const md = renderTasks(one(12), opts({ platform: "both" }));
    expect(md).toMatch(/^SNAG-12 · P2 · iOS \+ Android · /);
    expect(md).toContain("Measured (iOS)");
    expect(md).toContain("Measured (Android)");
    expect(md).not.toContain("is fine");
    expect(md).toContain("custom pages.\n");
    expect(md).toContain("on iOS and Android.");
  });

  it("'Not reported on Android' when the issue isn't on it; won't fix is named", () => {
    expect(renderTasks(one(14), opts({ platform: "ios" }))).toContain("Not reported on Android.");
    const wf = one(12, { platforms: [one(12).issues[0]!.platforms[0]!, { ...one(12).issues[0]!.platforms[1]!, status: "wont_fix" }] });
    expect(renderTasks(wf, opts({ platform: "ios" }))).toContain("Android: won't fix.");
  });

  it("a one-platform project never names a difference", () => {
    const single = { ...one(14), project: { ...one(14).project, platforms: ["ios" as Platform] } };
    expect(platformDifference(single, single.issues[0]!, ["ios"])).toEqual([]);
  });

  it("doneWhen falls back on the type", () => {
    const i = { expected: null, expectedConfirmed: false, element: null, elementName: "Badge", type: "missing" as const };
    expect(doneWhen(i, "PDP", ["android"])).toBe("Badge on PDP is shown as in the design on Android.");
  });
});

describe("platform preselection (dialog)", () => {
  const issue = (...p: [Platform, "open" | "resolved" | "wont_fix"][]) => ({ platforms: p.map(([platform, status]) => ({ platform, status })) });
  const both: Platform[] = ["ios", "android"];

  it("open on Android only → Android", () => {
    expect(initialPlatform(issue(["ios", "resolved"], ["android", "open"]), both)).toBe("android");
    expect(initialPlatform(issue(["android", "open"]), both)).toBe("android");
  });
  it("opened from the step view on iOS → iOS (when the issue is on iOS)", () => {
    expect(initialPlatform(issue(["ios", "open"], ["android", "open"]), both, "ios")).toBe("ios");
    expect(initialPlatform(issue(["ios", "resolved"], ["android", "open"]), both, "ios")).toBe("ios");
    expect(initialPlatform(issue(["android", "open"]), both, "ios")).toBe("android");
  });
  it("open on both → Both; nothing open → all its platforms", () => {
    expect(initialPlatform(issue(["ios", "open"], ["android", "open"]), both)).toBe("both");
    expect(initialPlatform(issue(["ios", "resolved"], ["android", "resolved"]), both)).toBe("both");
  });
  it("batch: per issue by default, one override for all", () => {
    const androidOnly = { ...d.issues.find((i) => i.number === 12)!, platforms: [{ ...d.issues.find((i) => i.number === 12)!.platforms[0]!, status: "resolved" as const }, { ...d.issues.find((i) => i.number === 12)!.platforms[1]!, status: "open" as const }] };
    expect(taskPlatforms(d, androidOnly)).toEqual(["android"]);
    expect(taskPlatforms(d, d.issues.find((i) => i.number === 20)!)).toEqual(["ios", "android"]);
    expect(taskPlatforms(d, d.issues.find((i) => i.number === 20)!, "ios")).toEqual(["ios"]);
    expect(cardPlatformFor(d, androidOnly, "both")).toBe("android");
  });
});

describe("batch (snag-tasks@8)", () => {
  for (const c of COMBOS) {
    it(`snapshot · ${comboName(c)}`, () => {
      const md = renderTasks(handoff, comboOpts(c));
      expect(md).toMatchSnapshot();
      expect(md.includes("compare_stores/get_document")).toBe(c.compare);
      expect(md).toContain(c.submit ? "Then submit_proposal" : "Create a draft and wait for my OK.");
    });
  }

  it("one header block, entries grouped by screen, one Task, the batch and write-back rules", () => {
    const md = renderTasks(handoff, opts());
    expect(md.match(/^Task, for each issue:$/gm)).toHaveLength(1);
    expect(md).toContain("one proposal per screen or theme change");
    expect(md).toContain("Write back one line per issue: SNAG-n → proposal <review URL>");
    expect([...md.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual(["SPLASH · step 1", "PDP - DEFAULT (Default) · step 2", "CART · step 3"]);
    expect([...md.matchAll(/^- SNAG-(\d+)/gm)].map((m) => Number(m[1]))).toEqual([3, 12, 14, 20]);
    expect(md).toContain("Platform: as reported (each issue's open platforms)");
    expect(md).toMatch(/^- SNAG-20 · P1 · iOS \+ Android · CART › Checkout button$/m);
  });

  it("an override applies to every issue", () => {
    const md = renderTasks(handoff, opts({ platform: "android" }));
    expect(md).toContain("Platform: Android");
    expect([...md.matchAll(/^- SNAG-\d+ · P\d · (\S+)/gm)].map((m) => m[1])).toEqual(["Android", "Android", "Android", "Android"]);
  });
});

describe("data only (hub tasks.md / task/<n>.md, Export for Claude ZIP)", () => {
  it("has no Task and no write-back, and always the links", () => {
    const md = renderTasks(handoff);
    expect(md).toContain(`<!-- ${TASKS_FORMAT} -->`);
    expect(md).toContain("Store: sculpted-uat (Venn MCP)");
    expect(md).not.toContain("Task, for each issue");
    expect(md).not.toContain("Write back");
    expect(md).toContain(`Snagboard issue: ${APP}/p/abc234defghj/s/101-2?issue=12&platform=ios`);
    expect(md).toContain("Figma layer: https://www.figma.com/design/FILE/?node-id=I101-541%3B12-3");
    const task = renderTaskData(d, d.issues.find((i) => i.number === 3)!, 2, { hubIssueUrl: (n) => `${APP}/c/KEY/issue/${n}` });
    expect(task[0]).toBe("## SNAG-3 · P3 · iOS · SPLASH › Logo");
    expect(task).toContain(`Hub issue page: ${APP}/c/KEY/issue/3`);
    expect(task.join("\n")).not.toContain("Task:");
  });
});

describe("Send to… text and options", () => {
  it("tasksText = the task only, with the project's store when none is typed", () => {
    const text = tasksText(TEMPLATE, one(12), { store: null, platform: "ios", figmaLink: false, issueLink: false, compare: [], submit: false });
    expect(text.startsWith("SNAG-12 · P2 · iOS")).toBe(true);
    expect(text).toContain("Store: sculpted-uat (Venn MCP)");
    expect(text).not.toContain("This paragraph is not copied");
  });

  it("options round-trip through the query", () => {
    const q = vennSearch({ platform: "android", figmaLink: true, issueLink: false, compare: ["a-uat", "b-uat"], submit: true, store: "x-uat" });
    expect(q).toBe("&vennPlatform=android&figma=1&compare=a-uat%2Cb-uat&submit=1&store=x-uat");
    expect(parseVennOptions(new URLSearchParams(q.slice(1)))).toEqual({ store: "x-uat", platform: "android", figmaLink: true, issueLink: false, compare: ["a-uat", "b-uat"], submit: true });
    expect(parseVennOptions(new URLSearchParams(""))).toEqual({ store: null, platform: "auto", figmaLink: false, issueLink: false, compare: [], submit: false });
    expect(() => parseVennOptions(new URLSearchParams("store=Not%20A%20Key!"))).toThrow();
  });
});

describe("proposal-link write-back (Paste from Claude)", () => {
  const answer = [
    "I created one draft proposal for the price colour.",
    "",
    "**SNAG-12** → proposal https://store-editor.example.com/proposals/abc123",
    "- SNAG-14, SNAG-20 -> proposal: <https://store-editor.example.com/proposals/def456>.",
    "#3 → proposal [Logo fix](https://store-editor.example.com/proposals/ghi789)",
    "SNAG-21 → no proposal (code change needed)",
    "SNAG-9 → proposal http://insecure.example.com/p/1",
  ].join("\n");

  it("finds the lines anywhere in the answer, one link per issue (lists share one), https only", () => {
    const r = parseProposalLinks(answer);
    expect(r.links).toEqual([
      { number: 3, url: "https://store-editor.example.com/proposals/ghi789" },
      { number: 12, url: "https://store-editor.example.com/proposals/abc123" },
      { number: 14, url: "https://store-editor.example.com/proposals/def456" },
      { number: 20, url: "https://store-editor.example.com/proposals/def456" },
    ]);
    expect(r.errors).toEqual([{ line: "SNAG-9 → proposal http://insecure.example.com/p/1", message: "Use the proposal's https review link." }]);
    expect(r.ignored).toBe(2);
  });

  it("a later line wins for the same issue", () => {
    expect(parseProposalLinks("SNAG-1 → proposal https://a.example.com/1\nSNAG-1 → proposal https://a.example.com/2").links).toEqual([{ number: 1, url: "https://a.example.com/2" }]);
  });

  it("is detected as its own format (not Jira keys), even with prose around it", () => {
    expect(detectPasteFormat(answer)).toBe("proposals");
    expect(detectPasteFormat("SNAG-12 → proposal https://x.example.com/p")).toBe("proposals");
    expect(detectPasteFormat("#12 ABC-123")).toBe("jira");
    expect(detectPasteFormat("Some prose only")).toBe("unknown");
  });
});

describe("Cursor rules file (snagboard.mdc, B19)", () => {
  const text = readFileSync(path.join(process.cwd(), "prompts", "cursor", "snagboard.mdc"), "utf8");

  it("is a Cursor rule for Fix with Venn proposal tasks", () => {
    expect(text).toMatch(/^---\ndescription: .+\nglobs:\nalwaysApply: false\n---\n/);
    expect(text).toContain("snag-tasks@8");
    expect(text).toContain("Venn MCP");
  });

  it("says: read first, minimal change, drafts unless told to submit, never production, no patch_document unless asked", () => {
    expect(text).toMatch(/Investigate read-only before any change/);
    expect(text).toMatch(/minimal change/);
    expect(text).toMatch(/proposals as \*\*DRAFTS\*\*/);
    expect(text).toMatch(/Submit \(submit_proposal\) only when the task says/);
    expect(text).toMatch(/\*\*Never\*\* write production config/);
    expect(text).toMatch(/\*\*Never\*\* call patch_document unless I explicitly ask/);
    expect(text).toContain("__uat_only");
    expect(text).toMatch(/Never invent values/);
  });

  it("reports proposal title + review URL and ends with the write-back lines", () => {
    expect(text).toMatch(/its title, .*and its review URL/);
    expect(text).toContain("`SNAG-12 → proposal <review URL>`");
    // The format the rules ask for is the one Paste from Claude reads.
    expect(parseProposalLinks("SNAG-12 → proposal https://editor.example.com/r/1").links).toHaveLength(1);
  });
});
