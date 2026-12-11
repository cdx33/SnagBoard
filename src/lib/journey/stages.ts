import { PLATFORM_LABEL } from "@shared/constants";
import { dashboardHref } from "@/lib/dashboard/filters";
import { stepPath } from "@/lib/step/types";
import {
  STAGE_IDS,
  STAGE_TITLE,
  type Journey,
  type JourneyAction,
  type JourneyInput,
  type JourneyPlatformInput,
  type JourneyStage,
  type StageId,
} from "./types";

/**
 * Project journey (SPEC §8.4): every stage is derived from data — only Skip / Mark done (Features) and Mark handed off
 * (per round) are set by hand. Pure; table-tested in `stages.test.ts`.
 */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "iOS 34 / 98 · Android 12 / 98" (just "34 / 98" with one platform). */
export function perPlatform(input: JourneyInput, part: (p: JourneyPlatformInput) => string): string {
  if (input.platforms.length === 1) return part(input.platforms[0]!);
  return input.platforms.map((p) => `${PLATFORM_LABEL[p.platform]} ${part(p)}`).join(" · ");
}

const ratio = (a: number, b: number) => `${a} / ${b}`;

export function importedOn(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

export const recheckHref = (slug: string, key: string, platform: JourneyPlatformInput["platform"]) =>
  `/p/${slug}/s/${key}?recheck=1&platform=${platform}`;

/** Facts the stages and the next-step rules share. */
export function journeyFacts(input: JourneyInput) {
  const missingShot = input.platforms.find((p) => p.requiredDone < p.required && p.firstMissing !== null) ?? null;
  const unreviewed = [...input.platforms].sort((a, b) => a.reviewed - b.reviewed).find((p) => p.firstUnreviewed !== null) ?? null;
  const recheckPending = input.round >= 2 ? (input.platforms.find((p) => p.recheckDone < p.recheckTotal) ?? null) : null;
  const featuresSettled = input.marks.featuresSkipped || input.marks.featuresDone || (input.features.detected && input.features.unmapped === 0);
  const coverageOk = input.features.count === 0 || input.marks.featuresSkipped || input.features.notChecked === 0;
  const ready = input.firstPassDone && input.issues.openP1P2 === 0 && coverageOk;
  return { missingShot, unreviewed, recheckPending, featuresSettled, coverageOk, ready };
}

function withoutWrites(actions: JourneyAction[], input: JourneyInput): JourneyAction[] {
  if (!input.readOnly) return actions;
  return actions.filter((a) => a.kind === "href" || (a.kind === "dialog" && (a.dialog === "export-claude" || a.dialog === "guide")));
}

type Draft = Omit<JourneyStage, "title" | "status"> & { state: "done" | "skipped" | "open"; waiting?: boolean };

function draftStages(input: JourneyInput): Draft[] {
  const { slug, round } = input;
  const f = journeyFacts(input);
  const features = (): Draft => {
    const { count, unmapped, detected } = input.features;
    const actions: JourneyAction[] = [{ kind: "href", label: "Open Features", href: `/p/${slug}/features` }];
    if (input.marks.featuresSkipped) {
      return {
        id: "features",
        state: "skipped",
        optional: true,
        reason: "Skipped — open Features any time to check them.",
        actions: [...actions, { kind: "mark", label: "Undo skip", mark: "features_skipped", undo: true }],
      };
    }
    const matched = detected ? `${plural(count, "feature")} matched` : "Not detected yet";
    if (f.featuresSettled) {
      const marked = input.marks.featuresDone && !(detected && unmapped === 0);
      return {
        id: "features",
        state: "done",
        optional: true,
        reason: marked ? `${matched} · marked done` : `${matched} · every component mapped`,
        actions: marked ? [...actions, { kind: "mark", label: "Undo mark done", mark: "features_done", undo: true }] : actions,
      };
    }
    const what = unmapped === null ? "open Features to check unmapped components" : `${plural(unmapped, "unmapped component")}`;
    return {
      id: "features",
      state: "open",
      optional: true,
      reason: `${matched} · ${what}`,
      actions: [
        ...actions,
        ...(input.isTeam ? [{ kind: "href", label: "Import integrations CSV", href: "/catalogue?import=1" } as const] : []),
        { kind: "mark", label: "Mark done", mark: "features_done" },
        { kind: "mark", label: "Skip", mark: "features_skipped" },
      ],
    };
  };

  const screenshots = (): Draft => {
    const done = input.platforms.every((p) => p.requiredDone >= p.required);
    const actions: JourneyAction[] = f.missingShot
      ? [
          {
            kind: "href",
            label: input.platforms.length > 1 ? `Add ${PLATFORM_LABEL[f.missingShot.platform]} screenshots` : "Add screenshots",
            href: stepPath(slug, f.missingShot.firstMissing!, f.missingShot.platform),
          },
        ]
      : [];
    if (round === 1) {
      return { id: "screenshots", state: done ? "done" : "open", reason: `${perPlatform(input, (p) => ratio(p.requiredDone, p.required))} have a screenshot`, actions };
    }
    const required = input.platforms.reduce((n, p) => n + p.required, 0);
    const spot = input.platforms.reduce((n, p) => n + p.spot, 0);
    return {
      id: "screenshots",
      state: done ? "done" : "open",
      reason:
        required === 0
          ? `Round ${round}: no screen with open issues needs a new screenshot`
          : `To re-check: ${perPlatform(input, (p) => ratio(p.requiredDone, p.required))} have a round ${round} screenshot`,
      detail: spot > 0 ? `Spot-check for regressions (optional): ${perPlatform(input, (p) => ratio(p.spotDone, p.spot))}` : undefined,
      actions,
    };
  };

  const review = (): Draft => {
    if (input.firstPassDone) return { id: "review", state: "done", reason: "First pass complete", actions: [] };
    const u = f.unreviewed;
    const actions: JourneyAction[] = u ? [{ kind: "href", label: "Continue reviewing", href: stepPath(slug, u.firstUnreviewed!, u.platform) }] : [];
    if (input.isTeam) actions.push({ kind: "dialog", label: "Finish first pass now", dialog: "finish-first-pass" });
    return { id: "review", state: "open", reason: `${perPlatform(input, (p) => ratio(p.reviewed, input.screens))} reviewed`, actions };
  };

  const triage = (): Draft => {
    const { suggested, unconfirmedP1P2, notHandedOff, open } = input.issues;
    if (suggested > 0) {
      return {
        id: "triage",
        state: "open",
        reason: `${plural(suggested, "Claude suggestion")} waiting for a decision`,
        actions: [{ kind: "href", label: "Review suggestions", href: dashboardHref(slug, { status: "suggested" }) }],
      };
    }
    if (unconfirmedP1P2 > 0) {
      return {
        id: "triage",
        state: "open",
        reason: `${plural(unconfirmedP1P2, "P1/P2 issue")} from Claude need${unconfirmedP1P2 === 1 ? "s" : ""} the severity confirmed`,
        actions: [{ kind: "href", label: "Confirm severities", href: dashboardHref(slug, { triage: "unconfirmed" }) }],
      };
    }
    if (notHandedOff > 0) {
      return {
        id: "triage",
        state: "open",
        reason: `${plural(notHandedOff, "open issue")} not sent to Jira or a Venn proposal yet`,
        actions: [
          { kind: "dialog", label: "Send to…", dialog: "send", template: "create-jira" },
          { kind: "mark", label: "Mark handed off", mark: "handed_off" },
        ],
      };
    }
    const reason = open === 0 ? "Nothing to hand off" : input.marks.handedOff ? `Marked handed off in round ${round}` : `All ${plural(open, "open issue")} sent or in Jira`;
    return {
      id: "triage",
      state: "done",
      reason,
      actions: input.marks.handedOff ? [{ kind: "mark", label: "Undo handed off", mark: "handed_off", undo: true }] : [],
    };
  };

  const fixing = (): Draft => {
    if (round >= 2 && f.recheckPending) return { id: "fixing", state: "done", reason: `The round ${round} build is here`, actions: [] };
    const { openP1P2, open } = input.issues;
    if (openP1P2 === 0) return { id: "fixing", state: "done", reason: open > 0 ? "Only P3 polish left" : "Nothing open", actions: [] };
    return {
      id: "fixing",
      state: "open",
      reason: `${plural(openP1P2, "P1/P2 issue")} open — waiting for the next build`,
      actions: input.isTeam
        ? [{ kind: "dialog", label: "Start new round", dialog: "start-round" }]
        : [{ kind: "href", label: "View open issues", href: dashboardHref(slug) }],
    };
  };

  const recheck = (): Draft => {
    if (round === 1) return { id: "recheck", state: "open", waiting: true, reason: "Starts with round 2, once a new build is ready", actions: [] };
    const total = input.platforms.reduce((n, p) => n + p.recheckTotal, 0);
    if (total === 0) return { id: "recheck", state: "done", reason: "Nothing from earlier rounds to re-check", actions: [] };
    const p = f.recheckPending;
    return {
      id: "recheck",
      state: p ? "open" : "done",
      reason: `${perPlatform(input, (x) => ratio(x.recheckDone, x.recheckTotal))} re-checked`,
      actions:
        p && p.recheckFirst
          ? [{ kind: "href", label: input.platforms.length > 1 ? `Start re-check on ${PLATFORM_LABEL[p.platform]}` : "Start re-check", href: recheckHref(slug, p.recheckFirst, p.platform) }]
          : [],
    };
  };

  const signoff = (): Draft => {
    const actions: JourneyAction[] = [
      { kind: "dialog", label: "Round report", dialog: "export-claude", preset: "round" },
      { kind: "dialog", label: "Client update", dialog: "send", template: "client-summary" },
    ];
    if (f.ready) return { id: "signoff", state: "done", reason: "No open P1/P2 issues on any platform", actions };
    const missing = [
      input.firstPassDone ? null : "first pass not done",
      input.issues.openP1P2 > 0 ? `${input.issues.openP1P2} P1/P2 open` : null,
      f.coverageOk ? null : `${plural(input.features.notChecked, "feature")} not checked`,
    ].filter(Boolean);
    return { id: "signoff", state: "open", reason: `Not yet: ${missing.join(" · ")}`, actions };
  };

  // Before the first pass, "nothing to hand off / nothing open" only means nothing was looked at yet.
  const afterReview = (d: Draft): Draft =>
    input.firstPassDone || d.state !== "done" ? d : { ...d, state: "open", waiting: true, reason: "Comes after the review", actions: [] };

  return [
    { id: "imported", state: "done", reason: `Imported ${importedOn(input.importedAt)} · ${plural(input.screens, "screen")}`, actions: [] },
    features(),
    screenshots(),
    review(),
    afterReview(triage()),
    afterReview(fixing()),
    recheck(),
    signoff(),
  ];
}

export function deriveJourney(input: JourneyInput): Journey {
  const drafts = draftStages(input);
  const ready = drafts.find((d) => d.id === "signoff")!.state === "done";
  const current: StageId = ready
    ? "signoff"
    : (drafts.find((d) => d.state === "open" && !d.optional && !d.waiting)?.id ?? "signoff");
  const stages: JourneyStage[] = drafts.map(({ state, waiting, ...d }) => ({
    ...(void waiting, d),
    title: STAGE_TITLE[d.id],
    status: d.id === current && !ready ? "current" : state === "open" ? "todo" : state,
    actions: withoutWrites(d.actions, input),
  }));
  return {
    stages,
    current,
    index: STAGE_IDS.indexOf(current) + 1,
    done: stages.filter((s) => s.status === "done" || s.status === "skipped").length,
    ready,
    round: input.round,
  };
}
