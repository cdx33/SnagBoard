# B06 — Map modal, dashboard, rounds, re-check

**Model** Sonnet 5.5 · **Effort** high · **Plan mode off** (plan in your head, then build).
**Read**: `docs/SPEC.md` §5, §7, §8.

## Goal
See the whole project at a glance, jump anywhere, and track progress across builds.

## Build
1. **Stats service** `src/server/stats.ts`: one function computing every dashboard number exactly as SPEC §5
   (pure function over rows + a DB query wrapper). Used by the dashboard, the map and exports.
2. **Map modal** (`M`, Map button): everything in SPEC §7 — category columns, thumbnail cards with badges and up to
   3 issue lines, current screen highlight, search (auto-focus, Enter jumps), filters, size slider (remembered),
   lazy thumbnails, Esc/outside click closes. One API call `GET /api/p/[slug]/map` returning a compact payload.
3. **Dashboard** `/p/[slug]/dashboard`: SPEC §8 — locked state before first pass (progress + Continue reviewing;
   team: "Finish first pass now" with confirm), then tiles, round card, by severity, by category, top screens,
   filterable issue list (URL query keeps filters so links can be shared), outputs section (buttons wired in B07;
   show them disabled with "Coming in B07" until then).
4. **First pass completion**: when the last screen is marked reviewed, set `firstPassCompletedAt`, log the event,
   show a one-time dialog "First pass complete — N issues found. Open the dashboard?".
5. **Rounds**: team "Start new round" (confirm dialog explaining: upload new build shots, then re-check open issues).
   **Re-check mode** (`/p/[slug]/s/[key]?recheck=1`): navigation limited to screens with not-yet-re-checked open
   issues; side panel shows big **Still there** / **Fixed** per issue; top bar shows "Re-check: 23 / 40"; exit button.
   When all are done → toast + back to dashboard.
6. Project entry logic (B04) now opens the dashboard after the first pass, as SPEC §6.

## Tests
- Unit: stats function with a handmade dataset covering every counter (persisting vs not re-checked vs new this round).
- Playwright: map search + jump; filter "With open issues"; complete first pass on the sample project → dashboard
  unlocks; start round 2 → re-check one issue as Still there and one as Fixed → tiles update.

## Done when
- Map opens in < 300 ms on a 150-screen project after first load (thumbs lazy).
- Hand-off per `CLAUDE.md`.
