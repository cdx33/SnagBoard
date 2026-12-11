import { describe, expect, it } from "vitest";
import { deriveJourney } from "./stages";
import { journeyInput, platformInput } from "./test-fixtures";
import type { JourneyInput, JourneyPlatformInput, StageId, StageStatus } from "./types";

/** Reviewed round 1 with shots everywhere, nothing open. */
const reviewed = (p: Partial<JourneyPlatformInput> = {}) =>
  platformInput({ reviewed: 4, firstUnreviewed: null, requiredDone: 4, firstMissing: null, ...p });

const statuses = (input: JourneyInput) => Object.fromEntries(deriveJourney(input).stages.map((s) => [s.id, s.status])) as Record<StageId, StageStatus>;

describe("deriveJourney — stage statuses (SPEC §8.4)", () => {
  const cases: { name: string; input: JourneyInput; current: StageId; expect: Partial<Record<StageId, StageStatus>> }[] = [
    {
      name: "fresh project: Screenshots is current, Features (optional) stays to do",
      input: journeyInput(),
      current: "screenshots",
      expect: { imported: "done", features: "todo", screenshots: "current", review: "todo", triage: "todo", fixing: "todo", recheck: "todo", signoff: "todo" },
    },
    {
      name: "Features skipped",
      input: journeyInput({ marks: { featuresSkipped: true } }),
      current: "screenshots",
      expect: { features: "skipped" },
    },
    {
      name: "Features done by data: detected and nothing unmapped",
      input: journeyInput({ features: { unmapped: 0 } }),
      current: "screenshots",
      expect: { features: "done" },
    },
    {
      name: "Features marked done by hand",
      input: journeyInput({ marks: { featuresDone: true } }),
      current: "screenshots",
      expect: { features: "done" },
    },
    {
      name: "Features unknown unmapped count stays to do",
      input: journeyInput({ features: { unmapped: null } }),
      current: "screenshots",
      expect: { features: "todo" },
    },
    {
      name: "all shots in, first pass not done: Review is current",
      input: journeyInput({ platforms: [platformInput({ requiredDone: 4, firstMissing: null, reviewed: 2, firstUnreviewed: "101-3" })] }),
      current: "review",
      expect: { screenshots: "done", review: "current" },
    },
    {
      name: "two platforms: one platform missing shots keeps Screenshots current",
      input: journeyInput({ platforms: [reviewed(), platformInput({ platform: "android" })] }),
      current: "screenshots",
      expect: { screenshots: "current" },
    },
    {
      name: "suggestions pending: Triage is current",
      input: journeyInput({ firstPassDone: true, platforms: [reviewed()], issues: { suggested: 2, open: 1, openP1P2: 1 } }),
      current: "triage",
      expect: { review: "done", triage: "current", fixing: "todo" },
    },
    {
      name: "unconfirmed P1/P2: Triage is current",
      input: journeyInput({ firstPassDone: true, platforms: [reviewed()], issues: { open: 2, openP1P2: 2, unconfirmedP1P2: 1 } }),
      current: "triage",
      expect: { triage: "current" },
    },
    {
      name: "not handed off: Triage is current",
      input: journeyInput({ firstPassDone: true, platforms: [reviewed()], issues: { open: 2, openP1P2: 1, notHandedOff: 2 } }),
      current: "triage",
      expect: { triage: "current" },
    },
    {
      name: "handed off with P1/P2 open in round 1: Fixing is current, Re-check waits",
      input: journeyInput({ firstPassDone: true, platforms: [reviewed()], issues: { open: 2, openP1P2: 1 }, marks: { handedOff: true } }),
      current: "fixing",
      expect: { triage: "done", fixing: "current", recheck: "todo", signoff: "todo" },
    },
    {
      name: "only P3 left and features unchecked: Fixing done, nothing current but sign-off",
      input: journeyInput({ firstPassDone: true, platforms: [reviewed()], issues: { open: 1 }, features: { unmapped: 0 } }),
      current: "signoff",
      expect: { fixing: "done", recheck: "todo", signoff: "current" },
    },
    {
      name: "ready: no P1/P2 and coverage complete → sign-off done and current",
      input: journeyInput({ firstPassDone: true, platforms: [reviewed()], issues: { open: 1 }, features: { notChecked: 0, unmapped: 0 } }),
      current: "signoff",
      expect: { signoff: "done", fixing: "done" },
    },
    {
      name: "ready with Features skipped ignores coverage",
      input: journeyInput({ firstPassDone: true, platforms: [reviewed()], marks: { featuresSkipped: true } }),
      current: "signoff",
      expect: { features: "skipped", signoff: "done" },
    },
    {
      name: "round 2 just started: journey goes back to Screenshots",
      input: journeyInput({
        round: 2,
        firstPassDone: true,
        issues: { open: 2, openP1P2: 1 },
        platforms: [reviewed({ required: 1, requiredDone: 0, firstMissing: "101-4", spot: 3, recheckTotal: 2, recheckFirst: "101-4" })],
      }),
      current: "screenshots",
      expect: { screenshots: "current", review: "done", triage: "done", fixing: "done", recheck: "todo" },
    },
    {
      name: "round 2 shots in: Re-check is current, Fixing done (the build is here)",
      input: journeyInput({
        round: 2,
        firstPassDone: true,
        issues: { open: 2, openP1P2: 1 },
        platforms: [reviewed({ required: 1, requiredDone: 1, spot: 3, recheckTotal: 2, recheckDone: 1, recheckFirst: "101-4" })],
      }),
      current: "recheck",
      expect: { screenshots: "done", fixing: "done", recheck: "current" },
    },
    {
      name: "round 2 re-checked, a new issue not handed off: back to Triage",
      input: journeyInput({
        round: 2,
        firstPassDone: true,
        issues: { open: 2, openP1P2: 2, notHandedOff: 1 },
        platforms: [reviewed({ required: 1, requiredDone: 1, recheckTotal: 2, recheckDone: 2 })],
      }),
      current: "triage",
      expect: { triage: "current", fixing: "todo", recheck: "done" },
    },
    {
      name: "round 2 re-checked and handed off, P1 still open: Fixing again",
      input: journeyInput({
        round: 2,
        firstPassDone: true,
        issues: { open: 1, openP1P2: 1 },
        platforms: [reviewed({ required: 1, requiredDone: 1, recheckTotal: 2, recheckDone: 2 })],
      }),
      current: "fixing",
      expect: { fixing: "current", recheck: "done" },
    },
    {
      name: "round 2 with nothing to re-check: Screenshots and Re-check done",
      input: journeyInput({ round: 2, firstPassDone: true, platforms: [reviewed({ required: 0, requiredDone: 0, spot: 4 })], features: { notChecked: 0, unmapped: 0 } }),
      current: "signoff",
      expect: { screenshots: "done", recheck: "done", signoff: "done" },
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const j = deriveJourney(c.input);
      expect(j.current).toBe(c.current);
      expect(statuses(c.input)).toMatchObject(c.expect);
      expect(j.index).toBe(j.stages.findIndex((s) => s.id === c.current) + 1);
    });
  }
});

describe("deriveJourney — reasons and actions", () => {
  const stage = (input: JourneyInput, id: StageId) => deriveJourney(input).stages.find((s) => s.id === id)!;

  it("Imported says the date and screen count", () => {
    expect(stage(journeyInput(), "imported").reason).toBe("Imported 3 Dec · 4 screens");
  });

  it("Screenshots per platform, button opens the first screen missing one", () => {
    const s = stage(journeyInput({ platforms: [reviewed(), platformInput({ platform: "android", requiredDone: 1, firstMissing: "101-2" })] }), "screenshots");
    expect(s.reason).toBe("iOS 4 / 4 · Android 1 / 4 have a screenshot");
    expect(s.actions[0]).toEqual({ kind: "href", label: "Add Android screenshots", href: "/p/abcdefghijkm/s/101-2?platform=android" });
  });

  it("round 2 Screenshots shows the optional spot-check counter", () => {
    const s = stage(journeyInput({ round: 2, platforms: [reviewed({ required: 2, requiredDone: 1, firstMissing: "101-4", spot: 2, spotDone: 1 })] }), "screenshots");
    expect(s.reason).toBe("To re-check: 1 / 2 have a round 2 screenshot");
    expect(s.detail).toBe("Spot-check for regressions (optional): 1 / 2");
  });

  it("Features offers Open, Import integrations CSV (team), Mark done and Skip", () => {
    expect(stage(journeyInput(), "features").actions.map((a) => a.label)).toEqual(["Open Features", "Import integrations CSV", "Mark done", "Skip"]);
    expect(stage(journeyInput({ isTeam: false }), "features").actions.map((a) => a.label)).toEqual(["Open Features", "Mark done", "Skip"]);
    expect(stage(journeyInput({ marks: { featuresSkipped: true } }), "features").actions.map((a) => a.label)).toEqual(["Open Features", "Undo skip"]);
  });

  it("Triage hand-off offers Send to… and Mark handed off", () => {
    const s = stage(journeyInput({ firstPassDone: true, platforms: [reviewed()], issues: { open: 3, notHandedOff: 3 } }), "triage");
    expect(s.reason).toBe("3 open issues not sent to Jira or a Venn proposal yet");
    expect(s.actions.map((a) => a.label)).toEqual(["Send to…", "Mark handed off"]);
  });

  it("Fixing: team starts a new round, others see the open issues", () => {
    const base = { firstPassDone: true, platforms: [reviewed()], issues: { open: 1, openP1P2: 1 } };
    expect(stage(journeyInput(base), "fixing").actions[0]).toMatchObject({ kind: "dialog", dialog: "start-round" });
    expect(stage(journeyInput({ ...base, isTeam: false }), "fixing").actions[0]).toMatchObject({ kind: "href", label: "View open issues" });
  });

  it("Re-check button enters re-check mode on the platform with work left", () => {
    const s = stage(
      journeyInput({ round: 2, platforms: [reviewed({ recheckTotal: 1, recheckDone: 1 }), reviewed({ platform: "android", recheckTotal: 2, recheckFirst: "101-5" })] }),
      "recheck",
    );
    expect(s.reason).toBe("iOS 1 / 1 · Android 0 / 2 re-checked");
    expect(s.actions[0]).toEqual({ kind: "href", label: "Start re-check on Android", href: "/p/abcdefghijkm/s/101-5?recheck=1&platform=android" });
  });

  it("Sign-off lists what's missing, and offers Round report + Client update", () => {
    const s = stage(journeyInput({ firstPassDone: true, platforms: [reviewed()], issues: { open: 2, openP1P2: 2 }, features: { notChecked: 1 } }), "signoff");
    expect(s.reason).toBe("Not yet: 2 P1/P2 open · 1 feature not checked");
    expect(s.actions.map((a) => a.label)).toEqual(["Round report", "Client update"]);
  });

  it("read-only projects drop every action that writes", () => {
    const j = deriveJourney(journeyInput({ readOnly: true, firstPassDone: true, platforms: [reviewed()], issues: { open: 1, openP1P2: 1, notHandedOff: 1 } }));
    const all = j.stages.flatMap((s) => s.actions);
    expect(all.some((a) => a.kind === "mark")).toBe(false);
    expect(all.some((a) => a.kind === "dialog" && (a.dialog === "send" || a.dialog === "start-round"))).toBe(false);
    expect(all.some((a) => a.kind === "dialog" && a.dialog === "export-claude")).toBe(true);
  });
});
