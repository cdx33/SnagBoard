import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isProjectSlug } from "@shared/slug";
import { checkFigmaLink, use01Prompt, USE04_PROMPT } from "@/lib/guide/prompts";
import { GUIDE_STEPS, GUIDE_STEP_IDS, initialStep, neighbour, parseDone, slugFromLink, toggleDone } from "@/lib/guide/steps";

/** Getting started guide (SPEC §8.6): steps, navigation, prompt field, USE-04. */

describe("Getting started guide", () => {
  it("has the 7 steps in order, each with what & why, where, how and Done when", () => {
    expect(GUIDE_STEPS.map((s) => s.id)).toEqual(["prepare", "integrations", "package", "import", "snag", "claude", "rounds"]);
    for (const s of GUIDE_STEPS) {
      expect(s.what).toHaveLength(2);
      expect(s.where.length).toBeGreaterThan(0);
      expect(s.how.length).toBeGreaterThan(0);
      expect(s.doneWhen.length).toBeGreaterThan(10);
    }
  });

  it("navigates Back / Next and stops at the ends", () => {
    expect(neighbour("prepare", -1)).toBeNull();
    expect(neighbour("prepare", 1)).toBe("integrations");
    expect(neighbour("claude", 1)).toBe("rounds");
    expect(neighbour("rounds", 1)).toBeNull();
  });

  it("opens the deep link, else the first step not done", () => {
    expect(initialStep("snag", [])).toBe("snag");
    expect(initialStep("nope", ["prepare", "integrations"])).toBe("package");
    expect(initialStep(null, [...GUIDE_STEP_IDS])).toBe("prepare");
  });

  it("stores done marks per browser as a clean, ordered list", () => {
    expect(parseDone(null)).toEqual([]);
    expect(parseDone("not json")).toEqual([]);
    expect(parseDone('["snag","bogus","prepare","snag"]')).toEqual(["prepare", "snag"]);
    expect(toggleDone(["snag"], "prepare")).toEqual(["prepare", "snag"]);
    expect(toggleDone(["prepare", "snag"], "snag")).toEqual(["prepare"]);
  });

  it("builds the USE-01 prompt live from the Figma link and warns without node-id", () => {
    expect(use01Prompt("")).toBe("Run prompts/USE-01-make-package.md for: <figma link to a page or section>");
    const link = "https://www.figma.com/design/AbC123/App?node-id=1-2";
    expect(use01Prompt(` ${link} `)).toBe(`Run prompts/USE-01-make-package.md for: ${link}`);
    expect(checkFigmaLink(link)).toBe("ok");
    expect(checkFigmaLink("https://www.figma.com/design/AbC123/App")).toBe("no-node");
    expect(checkFigmaLink("https://example.com/x?node-id=1-2")).toBe("not-figma");
    expect(checkFigmaLink("")).toBe("empty");
  });

  it("finds the slug in a pasted project link", () => {
    const slug = "abcdefghjkmn";
    expect(isProjectSlug(slug)).toBe(true);
    expect(slugFromLink(`https://snag.example.com/p/${slug}/s/101-1?issue=3`, isProjectSlug)).toBe(slug);
    expect(slugFromLink(slug, isProjectSlug)).toBe(slug);
    expect(slugFromLink("https://snag.example.com/import", isProjectSlug)).toBeNull();
  });
});

describe("prompts/USE-04-integrations-catalogue.md", () => {
  const file = readFileSync(new URL("../../prompts/USE-04-integrations-catalogue.md", import.meta.url), "utf8");

  it("exists and states the dropped-secrets rule", () => {
    expect(file).toMatch(/NEVER include API keys, tokens, secrets, passwords/);
    expect(file).toMatch(/"your details"/);
    expect(file).toMatch(/Columns I dropped/);
    expect(file).toMatch(/Name, Kind, Vendor, Match keywords, States to check, Notes/);
  });

  it("is the text the guide copies", () => {
    const block = file.slice(file.indexOf("<!-- use-04-prompt:start -->"), file.indexOf("<!-- use-04-prompt:end -->"));
    const inner = /````text\n([\s\S]*?)\n````/.exec(block)?.[1];
    expect(inner).toBe(USE04_PROMPT);
  });
});
