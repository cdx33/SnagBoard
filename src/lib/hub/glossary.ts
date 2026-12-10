import { ISSUE_TYPES, ISSUE_TYPE_LABEL } from "@shared/constants";
import { FEATURE_STATUSES, FEATURE_STATUS_LABEL } from "@shared/features";

/** The SPEC §1 terms Claude meets in the hub (guide/glossary). Data only. */
export const HUB_GLOSSARY: readonly (readonly [string, string])[] = [
  ["Project", "One imported design package = one snagging project."],
  ["Category", "A group of screens (e.g. \"pdp (product display page)\"), from the Figma layout."],
  ["Screen", "One Figma design frame, shown as one step. Key = Figma node id with `:` → `-` (e.g. `101-530`)."],
  ["Variant pair", "The same screen in two forms: phone (viewport height) and full (unclipped, long)."],
  ["Platform", "iOS or Android. A project checks one or both."],
  ["Build shot", "A screenshot of the real app for one screen on one platform. The latest per platform is current."],
  ["Issue", "A difference between design and build, pinned (point) or boxed (area) on the design or on a build shot. ID `SNAG-<n>`, never reused. Has a status per platform."],
  ["Reply", "A follow-up message in an issue's thread."],
  ["First pass", "Walking every screen once on every platform and marking it Reviewed."],
  ["Round", "One check of one app build. Round 1 starts at import; a new round starts when a new build is ready to re-check."],
  ["Persisting", "An issue from an earlier round, re-checked \"still there\" this round."],
  ["Not re-checked yet", "An open issue from an earlier round nobody re-checked this round."],
  ["Severity", "P1 = broken, or wrong content/function · P2 = visibly different from the design · P3 = polish."],
  ["Severity confirmed", "A person confirmed the severity. Claude's severities need a person before hand-off."],
  ["Issue type", `Optional: ${ISSUE_TYPES.map((t) => ISSUE_TYPE_LABEL[t]).join(" · ")}.`],
  ["Specs / Expected", "The font, size and colour (or layer size) of the design element under an issue, from the design annotations."],
  [
    "Element",
    "The Figma node an issue is about: its path (Header › Actions › Close icon), kind, size, node id and link, and its spec \"from Figma\" (font, fill, stroke, radius, auto layout padding/gap, shadow) copied when the issue was made.",
  ],
  ["Measured (visual facts)", "Measured by the server on the build shot: colour at the pin / in the box, the expected colour, ΔE (≤ 3 = match) and box size / offset vs the design element, in design px."],
  ["Feature", "Something to check across screens (feature, module, flow or integration), from the team-wide catalogue."],
  ["Feature status", `Per feature and platform: ${FEATURE_STATUSES.map((s) => FEATURE_STATUS_LABEL[s]).join(" · ")}.`],
  ["States to check", "A feature's checklist (e.g. GWP: Not reached · Reached · Redeemed), ticked per platform."],
  ["Duplicate", "An issue marked \"duplicate of SNAG-n\". It keeps its statuses but is left out of every number."],
  ["Suggested", "An issue proposed by Claude and not yet accepted by a person. Not in the hub."],
  ["Screen status", "Per screen and platform: Not reviewed · Reviewed · Has open issues · All fixed."],
  ["Journey", "The project's 8 stages: Imported · Features · Screenshots · Review · Triage & hand off · Fixing · Re-check · Ready for sign-off."],
  ["Next step", "The one action Snagboard suggests next, from the journey."],
  ["Issue card", "`SNAG-<n>.png`: design crop and build crop side by side at equal scale, the pin or box drawn on both, with a caption."],
  ["Baseline", "The ZIP uploaded to a Claude Project's Knowledge. The hub is current; the baseline may be older."],
  ["Claude hub", "These pages: read-only, always current, one project."],
];
