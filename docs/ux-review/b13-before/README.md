# B13 audit — before (1440 px)

Captured on 2026-12-09 with `UX_REVIEW=1 UX_OUT=docs/ux-review/b13-before npx playwright test e2e/ux-b13.spec.ts`
(sample project, iOS + Android, 4 screens): fresh project → build shots on the PDP, 3 issues, 2 Claude suggestions →
first pass on both platforms → round 2.

| File | What |
|---|---|
| 01-dashboard-fresh | Dashboard right after import |
| 02-step-fresh | First screen, nothing done |
| 03-step-with-pins | PDP with build shot and two pins |
| 04-thread | Issue #1 thread |
| 05-map | Map (iOS) |
| 06-dashboard-after-first-pass | Dashboard, round 1, first pass done, suggestions pending |
| 07-dashboard-round-2 | Dashboard after Start new round |
| 08-dashboard-help | `?` on the dashboard |
| 09-features | Features page |
| 10-tour | First-visit tips |

## What's unclear

1. **No "where are we".** Nothing on any page names the project's stage. Before the first pass the dashboard is a
   greyed wall of zeros (01); after it, it's eight cards of equal weight (06, 07). Nothing ranks them.
2. **Pending Claude suggestions are easy to miss.** Two suggestions wait for a decision, but the only trace is a
   purple "2" tile among seven tiles (06/07). Nothing says "decide these first".
3. **Rounds are passive.** Round 1 shows a paragraph ("When a new build is ready, start a new round…") with no
   button for non-team users and no sign of when that moment is. In round 2 the card has two primary buttons and the
   step view gives no hint that a re-check is waiting.
4. **Hand-off is invisible.** Nothing shows whether issues were sent to Jira/Cursor. The thread prints the raw template
   id ("Sent to create-jira"), and the Jira key appears only in the dashboard table.
5. **No issue history.** The thread (04) shows the current status per platform only. Whether an issue was fixed in an
   earlier round, verified, or reopened can't be seen anywhere in the UI.
6. **Pins have no legend.** Severity colours, the green check, grey won't-fix and purple dashed suggestions are
   explained nowhere. Duplicates look exactly like other pins on the canvas.
7. **Map cards don't say a screen's state.** (05) Not reviewed / reviewed is a small ✓ or nothing; the open badge is
   colour-only and only for the shown platform. CART has an open Android issue but looks clean on the iOS map. There
   is no "all fixed" state or filter.
8. **Help is hidden on the dashboard.** `?` works only as a key (08). There is no button, the Features page has no help,
   and the help lists tools only, not the process.
9. **The tour explains tools, not the job.** (10) Four tips about the toolbar, platform toggle, inspector and Mark
   reviewed. Nothing says what comes after reviewing.
10. **Empty states are uneven.** Stat tiles show bare zeros (01), "Screens with most open issues" says "No open
    issues. Nice." before anything was reviewed, the round-1 card has no action, and Features "Not checked yet" chips
    have no "what now".
11. **No activity.** Who uploaded, reviewed, sent or re-checked what is only visible inside an Export for Claude.
12. **Step top bar is busy but silent.** (03) Breadcrumb, step counter, two review pills, four links, ⋯ and name, but
    nothing about the project's progress or the screen's own state (e.g. "has open issues").
13. **Two primaries compete.** Fresh dashboard: "Continue reviewing" plus "Send to…" (disabled-looking purple) in
    Outputs. Round 2: two "Start re-check" primaries side by side.
