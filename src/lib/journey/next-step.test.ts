import { describe, expect, it } from "vitest";
import { nextStep, type NextStepRule } from "./next-step";
import { journeyInput, platformInput } from "./test-fixtures";
import type { JourneyInput, JourneyPlatformInput } from "./types";

const reviewed = (p: Partial<JourneyPlatformInput> = {}) =>
  platformInput({ reviewed: 4, firstUnreviewed: null, requiredDone: 4, firstMissing: null, ...p });
const settled = { firstPassDone: true, platforms: [reviewed()], features: { unmapped: 0, notChecked: 0 } };

describe("nextStep — one rule per branch (SPEC §8.4)", () => {
  const cases: { name: string; input: JourneyInput; rule: NextStepRule; sentence: string; primary: string; secondary: string | null }[] = [
    {
      name: "archived",
      input: journeyInput({ readOnly: true, issues: { suggested: 3 } }),
      rule: "archived",
      sentence: "This project is archived — everything is read-only.",
      primary: "Round report",
      secondary: null,
    },
    {
      name: "suggestions first",
      input: journeyInput({ issues: { suggested: 2 } }),
      rule: "suggestions",
      sentence: "Claude suggested 2 issues — accept or reject them.",
      primary: "Review suggestions",
      secondary: "How suggestions work",
    },
    {
      name: "missing screenshots (one platform)",
      input: journeyInput(),
      rule: "screenshots",
      sentence: "4 screens still need a screenshot.",
      primary: "Add screenshots",
      secondary: "How Snagboard works",
    },
    {
      name: "missing screenshots (two platforms names the platform)",
      input: journeyInput({ platforms: [reviewed(), platformInput({ platform: "android", requiredDone: 3, firstMissing: "101-5" })] }),
      rule: "screenshots",
      sentence: "1 screen still needs an Android screenshot.",
      primary: "Add screenshots",
      secondary: "How Snagboard works",
    },
    {
      name: "round 2 screenshots of screens to re-check",
      input: journeyInput({ round: 2, firstPassDone: true, platforms: [reviewed({ required: 2, requiredDone: 0, firstMissing: "101-4" })] }),
      rule: "screenshots",
      sentence: "2 screens to re-check need a round 2 screenshot.",
      primary: "Add screenshots",
      secondary: "How Snagboard works",
    },
    {
      name: "unreviewed screens (team can finish early)",
      input: journeyInput({ platforms: [platformInput({ requiredDone: 4, firstMissing: null, reviewed: 1, firstUnreviewed: "101-2" })] }),
      rule: "review",
      sentence: "3 screens to review.",
      primary: "Continue reviewing",
      secondary: "Finish first pass now",
    },
    {
      name: "unreviewed screens (link holder)",
      input: journeyInput({ isTeam: false, platforms: [platformInput({ requiredDone: 4, firstMissing: null, reviewed: 3, firstUnreviewed: "101-5" })] }),
      rule: "review",
      sentence: "1 screen to review.",
      primary: "Continue reviewing",
      secondary: "How Snagboard works",
    },
    {
      name: "re-check pending",
      input: journeyInput({ ...settled, round: 2, platforms: [reviewed({ required: 1, requiredDone: 1, recheckTotal: 3, recheckDone: 1, recheckFirst: "101-4" })] }),
      rule: "recheck",
      sentence: "2 issues from earlier rounds to re-check.",
      primary: "Start re-check",
      secondary: "How rounds work",
    },
    {
      name: "unconfirmed severities",
      input: journeyInput({ ...settled, issues: { open: 2, openP1P2: 2, unconfirmedP1P2: 1, notHandedOff: 2 } }),
      rule: "confirm-severity",
      sentence: "1 P1/P2 issue from Claude needs the severity confirmed.",
      primary: "Confirm severities",
      secondary: "Open issue list",
    },
    {
      name: "issues not handed off",
      input: journeyInput({ ...settled, issues: { open: 2, openP1P2: 1, notHandedOff: 2 } }),
      rule: "hand-off",
      sentence: "2 open issues haven't been sent to Jira or a Venn proposal.",
      primary: "Send to…",
      secondary: "Mark handed off",
    },
    {
      name: "fixing (team)",
      input: journeyInput({ ...settled, issues: { open: 2, openP1P2: 1 } }),
      rule: "fixing",
      sentence: "Waiting for fixes. Start a new round when the next build is ready.",
      primary: "Start new round",
      secondary: "How rounds work",
    },
    {
      name: "fixing (link holder)",
      input: journeyInput({ ...settled, isTeam: false, issues: { open: 2, openP1P2: 1 } }),
      rule: "fixing",
      sentence: "Waiting for fixes. Start a new round when the next build is ready.",
      primary: "View open issues",
      secondary: "How rounds work",
    },
    {
      name: "feature coverage incomplete",
      input: journeyInput({ ...settled, features: { unmapped: 0, notChecked: 3 } }),
      rule: "feature-coverage",
      sentence: "3 features still need a verdict.",
      primary: "Open Features",
      secondary: "Skip features",
    },
    {
      name: "unmapped components",
      input: journeyInput({ ...settled, features: { unmapped: 1, notChecked: 0 } }),
      rule: "features",
      sentence: "1 component isn't matched to a feature yet.",
      primary: "Open Features",
      secondary: "Skip features",
    },
    {
      name: "ready for sign-off",
      input: journeyInput({ ...settled, issues: { open: 1 } }),
      rule: "sign-off",
      sentence: "No open P1/P2 issues — ready for sign-off.",
      primary: "Round report",
      secondary: "Client update",
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const n = nextStep(c.input);
      expect(n.id).toBe(c.rule);
      expect(n.sentence).toBe(c.sentence);
      expect(n.primary.label).toBe(c.primary);
      expect(n.secondary?.label ?? null).toBe(c.secondary);
    });
  }
});

describe("nextStep — precedence", () => {
  const pairs: { name: string; input: JourneyInput; rule: NextStepRule }[] = [
    { name: "suggestions beat missing screenshots", input: journeyInput({ issues: { suggested: 1 } }), rule: "suggestions" },
    { name: "missing screenshots beat unreviewed screens", input: journeyInput(), rule: "screenshots" },
    {
      name: "unreviewed screens beat hand-off",
      input: journeyInput({ platforms: [platformInput({ requiredDone: 4, firstMissing: null })], issues: { open: 1, notHandedOff: 1 } }),
      rule: "review",
    },
    {
      name: "re-check beats unconfirmed severities",
      input: journeyInput({ ...settled, round: 2, platforms: [reviewed({ required: 1, requiredDone: 1, recheckTotal: 1, recheckFirst: "101-4" })], issues: { unconfirmedP1P2: 1 } }),
      rule: "recheck",
    },
    { name: "hand-off beats fixing", input: journeyInput({ ...settled, issues: { open: 1, openP1P2: 1, notHandedOff: 1 } }), rule: "hand-off" },
    { name: "fixing beats feature coverage", input: journeyInput({ ...settled, issues: { openP1P2: 1, open: 1 }, features: { notChecked: 2 } }), rule: "fixing" },
    { name: "skipped features never ask again", input: journeyInput({ ...settled, marks: { featuresSkipped: true }, features: { unmapped: 9, notChecked: 9 } }), rule: "sign-off" },
  ];
  for (const p of pairs) it(p.name, () => expect(nextStep(p.input).id).toBe(p.rule));

  it("links go where the sentence says", () => {
    expect(nextStep(journeyInput({ issues: { suggested: 1 } })).primary).toEqual({
      kind: "href",
      label: "Review suggestions",
      href: "/p/abcdefghijkm/dashboard?status=suggested#issues",
    });
    expect(nextStep(journeyInput({ ...settled, issues: { open: 1, openP1P2: 1, unconfirmedP1P2: 1 } })).primary).toMatchObject({
      href: "/p/abcdefghijkm/dashboard?triage=unconfirmed#issues",
    });
  });
});
