# B13 — Project journey & guidance UX

Goal: anyone opening a project sees where it is and what to do next, without being told.

First audit the current UI (dashboard, step view, map, issue thread, features page): capture screenshots at 1440 px
into docs/ux-review/b13-before/ and list what's unclear. Then update docs/SPEC.md (show the diff in the plan) and build.

1. Project journey (dashboard top, full; top bar, compact with current stage + progress). Stages, all derived from data
   (no manual ticking except Skip/Mark done where noted):
   Imported (package date, screens) → Features (optional: catalogue matched, unmapped mapped, integrations imported;
   buttons Import integrations CSV · Skip) → Screenshots (per platform x/N have a current shot; button opens the first
   screen missing one) → Review (first pass per platform) → Triage & hand off (no suggested issues pending, P1/P2 have
   severity confirmed, sent to Jira/Cursor or "Mark handed off") → Fixing (current round waiting for a new build; button
   Start new round) → Re-check (x/y re-checked; button Start re-check) → Ready for sign-off (no open P1/P2 on any
   platform, feature coverage complete; buttons Round report · Client update).
   Each stage: done / current / to do / skipped, one-line reason, one primary action. Stages can be revisited (a new
   round moves the journey back to Screenshots/Re-check). Store per round where relevant.
2. "Next step" card on the dashboard and as a dismissible banner on project open: one sentence + one primary button +
   one secondary link, chosen by a documented rule list (e.g. pending suggestions first, then missing screenshots, then
   unreviewed screens, then issues without Jira keys…).
3. Issue progress: timeline in the thread (Logged → Sent to Jira/Cursor (key) → Fixed per platform → Verified in round
   N / Reopened), from events. Compact chips in issue lists. Pin styles: open by severity, fixed = green check, won't
   fix = grey, duplicate = faded, suggested = purple dashed; legend in the ? panel.
4. Screen status everywhere (map cards, step header, screen lists): Not reviewed · Reviewed · Has open issues · All
   fixed ✓ — per platform, with icon + text, not colour alone. Map filter by these.
5. Recent activity panel on the dashboard (last 20 events, grouped, "Show all"), each linking to the issue/screen.
6. "How Snagboard works" guide (opens from ? and from the journey): the 8 stages with one sentence and a small
   illustration/screenshot each, plus links to Export for Claude and docs/CLAUDE-PROJECT.md. Replace/merge the
   first-visit tour so it points to the journey.
7. Empty states: every empty panel says what to do next with a button (no screenshots yet, no issues, no features
   matched, no Jira keys…).
8. Keep it calm: one primary button per area, consistent spacing, no new colours beyond the existing palette.

Tests: unit for stage derivation and next-step rules (table-driven, all branches incl. new round going backwards);
Playwright walking the sample project through every stage and checking the journey + next-step text and buttons.
After building, capture docs/ux-review/b13-after/ and fix anything that looks cluttered.

Decisions taken in planning (2026-12-08):
- Severity confirmed = per-issue flag; human-created issues are confirmed; Claude-set severities need a person
  (change it, Confirm severity in the thread, or bulk Confirm on a selection).
- Features stage done = detection ran + no unmapped components; "Import integrations CSV" links to the catalogue import.
- Round ≥ 2 Screenshots: required = screens with issues open from earlier rounds; the rest is an optional
  "Spot-check for regressions" counter that never blocks.
- Skip / Mark done / Mark handed off: any link holder, logged, undoable.

Hand off per CLAUDE.md as "B13:", with a "what to try" list.
