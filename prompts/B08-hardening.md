# B08 — Hardening, QA and polish

**Model** Opus 5.5 · **Effort** high · **Plan mode ON** (first produce a review list, then fix).
**Read**: `docs/SPEC.md` (all), `PROGRESS.md` decisions, the code.

## Goal
Make it trustworthy for a real team: no lost work, no confusing states, nice and consistent UI.

## Step 1 — Review (plan mode)
Check the code and the running app against every section of `docs/SPEC.md` and list gaps as a table:
`spec section · what's wrong · severity · fix`. Include at least:
- permissions: every mutating route checks same-origin + correct level; team-only routes really need the cookie/header.
- validation limits and error JSON on every route; 413 for oversized bodies; upload type/size enforced server-side.
- concurrency/version checks on every mutable row; soft delete everywhere; undo works after reload where promised.
- empty, loading, error and not-found states on every page; no blank first paint.
- keyboard shortcuts don't fire in inputs; focus management in dialogs/popovers.
- performance on the real example project (~98 screens): step load, map open, polling cost.
- copy: consistent terms, every empty state says what to do.
Wait for the user to approve the list.

## Step 2 — Fix and polish
Fix approved items. Visual polish pass: spacing on the 8 px grid, consistent radii/borders, severity colours,
truncation with tooltips, focus rings, hover states, skeletons. Add the `?` shortcuts sheet if missing.

## Step 3 — Tests and docs
- Full Playwright journey on the sample package: import → review all → issues → build shots → first pass →
  dashboard → round 2 re-check → exports → paste suggestions → paste Jira keys.
- README: final "Use it" section (team flow in 10 lines), troubleshooting (Figma 403, Blob limits, Vercel
  preview protection, import resume).

## Done when
- All approved gaps fixed, all tests green, README current, production checked by the user.
- Hand-off per `CLAUDE.md`; mark the build complete in `PROGRESS.md`.
