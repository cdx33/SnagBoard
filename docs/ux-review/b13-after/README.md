# B13 audit — after (1440 px)

Same walk as `../b13-before/` (`UX_REVIEW=1 UX_OUT=docs/ux-review/b13-after npx playwright test e2e/ux-b13.spec.ts`), same
file names, captured on 2026-12-09.

## How each "before" point was answered

| # | Before | After |
|---|---|---|
| 1 | No "where are we" | Journey card at the top of the dashboard (01, 06, 07): 8 stages with ✓ / ● / ○ / ⤼ and text, the selected stage's reason, and one **Next step** row. Compact "3/8 · Screenshots" chip in every top bar (step, dashboard, Features). |
| 2 | Suggestions easy to miss | Next-step rule 1: "Claude suggested 2 issues — accept or reject them." with **Review suggestions** as the page's primary (06, 07) and the same line in the step view's side panel. |
| 3 | Rounds are passive | Fixing stage says "Waiting for the next build" with **Start new round**; round 2 moves the journey back to Screenshots ("To re-check: 0 / 1 have a round 2 screenshot" + optional spot-check counter), then Re-check. Round card buttons are outline now. |
| 4 | Hand-off invisible | Thread shows the Jira key chip and "Sent to Create Jira tickets" (template title); lists show `Sent` / Jira key chips; Triage stage + "Mark handed off". |
| 5 | No issue history | Thread **Progress** timeline (04): Logged → Sent / Jira key → Severity confirmed → Fixed / Verified fixed on iOS in round 2 / Reopened / Still there. |
| 6 | No pin legend | Pins legend in `?` (step and dashboard); duplicates are faded on the canvas. |
| 7 | Map cards silent | Screen status per platform with icon + text (05): Not reviewed · Reviewed · Has open issues (n) · All fixed ✓; filters split into Status and Screenshot. CART now shows its Android issue on the iOS map. |
| 8 | Help hidden | Visible `?` on dashboard and Features (08); "How Snagboard works" guide from `?`, the journey card and the tour. |
| 9 | Tour explains tools only | First tip is the journey chip ("Where the project is", 10); the last tip offers "Open the guide". |
| 10 | Uneven empty states | One pattern (icon, one sentence that says what to do, one button): stat tiles, top screens, features, map, issue list, activity. |
| 11 | No activity | **Recent activity** card (07): last 20 events grouped ("reviewed 4 screens on iOS"), links to the issue/screen, "Show all". |
| 12 | Busy, silent step top bar | Journey chip + screen status chip; the category crumb and the long labels give way below 2xl so the screen name stays readable (03). |
| 13 | Two primaries | Next step owns the primary; first-pass, round and stage buttons are outline. One primary per area (journey card, Outputs' Send to…, Mark reviewed & next). |

## Clutter fixed after the first "after" pass

- The 8-column stepper overlapped at dashboard width ("Triage & hand off" ran into "Fixing") → 2 rows of 4.
- The selected stage repeated the Next step's button ("Add iOS screenshots" next to "Add screenshots") → actions that
  open the same link or dialog are shown once, whatever their label.
- The side-panel banner truncated its sentence ("Next step: C…") → sentence on its own line, button below.
- The step top bar lost the screen name at 1440 px → journey label, screen-status text and category crumb only from 2xl.
- Activity listed alternating iOS/Android reviews one per line → grouping joins the latest matching group in the
  10-minute window even with other lines in between.
- Map status "Android Has open issues (1)" wrapped mid-label → badges don't wrap.
