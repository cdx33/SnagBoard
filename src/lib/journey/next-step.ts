import { PLATFORM_LABEL } from "@shared/constants";
import { dashboardHref } from "@/lib/dashboard/filters";
import { stepPath } from "@/lib/step/types";
import { journeyFacts, recheckHref } from "./stages";
import type { JourneyAction, JourneyInput, NextStep } from "./types";

/**
 * "Next step" (SPEC §8.4): the first rule that matches wins. One sentence, one primary button, one secondary link.
 * Pure; table-tested in `next-step.test.ts`.
 */

const s = (n: number) => (n === 1 ? "" : "s");
const guide = (label = "How Snagboard works"): JourneyAction => ({ kind: "dialog", label, dialog: "guide" });

export const NEXT_STEP_RULES = [
  "archived",
  "suggestions",
  "screenshots",
  "review",
  "recheck",
  "confirm-severity",
  "hand-off",
  "fixing",
  "feature-coverage",
  "features",
  "sign-off",
] as const;
export type NextStepRule = (typeof NEXT_STEP_RULES)[number];

export function nextStep(input: JourneyInput): NextStep & { id: NextStepRule } {
  const { slug, round } = input;
  const f = journeyFacts(input);
  const two = input.platforms.length > 1;
  const on = (p: { platform: keyof typeof PLATFORM_LABEL }) => (two ? ` ${PLATFORM_LABEL[p.platform]}` : "");
  const onWord = (p: { platform: keyof typeof PLATFORM_LABEL }) => (two ? ` on ${PLATFORM_LABEL[p.platform]}` : "");
  const report: JourneyAction = { kind: "dialog", label: "Round report", dialog: "export-claude", preset: "round" };

  if (input.readOnly) {
    return { id: "archived", sentence: "This project is archived — everything is read-only.", primary: report, secondary: null };
  }

  const { suggested, unconfirmedP1P2, notHandedOff, openP1P2 } = input.issues;
  if (suggested > 0) {
    return {
      id: "suggestions",
      sentence: `Claude suggested ${suggested} issue${s(suggested)} — accept or reject ${suggested === 1 ? "it" : "them"}.`,
      primary: { kind: "href", label: "Review suggestions", href: dashboardHref(slug, { status: "suggested" }) },
      secondary: guide("How suggestions work"),
    };
  }

  const m = f.missingShot;
  if (m) {
    const n = m.required - m.requiredDone;
    const what = round === 1 ? "" : " to re-check";
    return {
      id: "screenshots",
      sentence:
        round === 1
          ? `${n} screen${s(n)} still need${n === 1 ? "s" : ""} ${two ? `an${on(m)}` : "a"} screenshot.`
          : `${n} screen${s(n)}${what} need${n === 1 ? "s" : ""} a round ${round}${on(m)} screenshot.`,
      primary: { kind: "href", label: "Add screenshots", href: stepPath(slug, m.firstMissing!, m.platform) },
      secondary: guide(),
    };
  }

  const u = f.unreviewed;
  if (!input.firstPassDone && u) {
    const n = input.screens - u.reviewed;
    return {
      id: "review",
      sentence: `${n} screen${s(n)} to review${onWord(u)}.`,
      primary: { kind: "href", label: "Continue reviewing", href: stepPath(slug, u.firstUnreviewed!, u.platform) },
      secondary: input.isTeam ? { kind: "dialog", label: "Finish first pass now", dialog: "finish-first-pass" } : guide(),
    };
  }

  const r = f.recheckPending;
  if (r && r.recheckFirst) {
    const n = r.recheckTotal - r.recheckDone;
    return {
      id: "recheck",
      sentence: `${n} issue${s(n)} from earlier rounds to re-check${onWord(r)}.`,
      primary: { kind: "href", label: "Start re-check", href: recheckHref(slug, r.recheckFirst, r.platform) },
      secondary: guide("How rounds work"),
    };
  }

  if (unconfirmedP1P2 > 0) {
    return {
      id: "confirm-severity",
      sentence: `${unconfirmedP1P2} P1/P2 issue${s(unconfirmedP1P2)} from Claude need${unconfirmedP1P2 === 1 ? "s" : ""} the severity confirmed.`,
      primary: { kind: "href", label: "Confirm severities", href: dashboardHref(slug, { triage: "unconfirmed" }) },
      secondary: { kind: "href", label: "Open issue list", href: dashboardHref(slug) },
    };
  }

  if (notHandedOff > 0) {
    return {
      id: "hand-off",
      sentence: `${notHandedOff} open issue${s(notHandedOff)} ${notHandedOff === 1 ? "hasn't" : "haven't"} been sent to Jira or a Venn proposal.`,
      primary: { kind: "dialog", label: "Send to…", dialog: "send", template: "create-jira" },
      secondary: { kind: "mark", label: "Mark handed off", mark: "handed_off" },
    };
  }

  if (openP1P2 > 0) {
    return {
      id: "fixing",
      sentence: "Waiting for fixes. Start a new round when the next build is ready.",
      primary: input.isTeam
        ? { kind: "dialog", label: "Start new round", dialog: "start-round" }
        : { kind: "href", label: "View open issues", href: dashboardHref(slug) },
      secondary: guide("How rounds work"),
    };
  }

  const skip: JourneyAction = { kind: "mark", label: "Skip features", mark: "features_skipped" };
  if (!f.coverageOk) {
    const n = input.features.notChecked;
    return {
      id: "feature-coverage",
      sentence: `${n} feature${s(n)} still need${n === 1 ? "s" : ""} a verdict.`,
      primary: { kind: "href", label: "Open Features", href: `/p/${slug}/features?show=not_checked` },
      secondary: skip,
    };
  }

  if (!f.featuresSettled) {
    const n = input.features.unmapped;
    return {
      id: "features",
      sentence:
        !input.features.detected
          ? "Features haven't been detected yet."
          : n === null
            ? "Check the components that aren't matched to a feature."
            : `${n} component${s(n)} ${n === 1 ? "isn't" : "aren't"} matched to a feature yet.`,
      primary: { kind: "href", label: "Open Features", href: `/p/${slug}/features` },
      secondary: skip,
    };
  }

  return {
    id: "sign-off",
    sentence: "No open P1/P2 issues — ready for sign-off.",
    primary: report,
    secondary: { kind: "dialog", label: "Client update", dialog: "send", template: "client-summary" },
  };
}
