# B09 — Platforms (iOS / Android) and "Send to…" handoff

**Model** Opus 5.5 · **Effort** high · **Plan mode ON** (show the `docs/SPEC.md` diff and the migration choices first).
**Read**: `docs/SPEC.md`, `PROGRESS.md` decisions, `docs/API.md`, `docs/PACKAGE-FORMAT.md`.

## Goal
Snag the iOS and the Android build of one design side by side, track each platform separately, and hand the results
to Jira / Cursor / devs / clients in one step.

## Step 1 — Spec first
Update `docs/SPEC.md` (§1 words, §2 permissions, §4 data, §5 statuses, §6 routes / step view / issues, §7 map,
§8 dashboard, §9 outputs + new §9.1 Send to…) with the rules below. Show the diff in the plan.

## Platforms
- Projects have `platforms` (default iOS + Android; one is allowed; team can change it).
- Build shots per platform per screen, each with its own history.
- Step view: segmented `[iOS | Android]` above the build image, key `P`, remembered per project; `?platform=` wins.
- Reviewed per screen per platform; `R` marks the shown platform; the first pass completes when every screen is
  reviewed on every enabled platform.
- Issues: a set of platforms with a status each (open / resolved / wont_fix); overall = open if any platform is open.
  A new issue is on the platform shown when it was created; "Also on <other>" adds it as open. Pins of an issue on both
  sit at the same relative position on each screenshot and can be dragged per platform.
- Canvas: issues on the shown platform (incl. both). Side panel: counts per platform.
- Dashboard: progress per platform, tiles split iOS / Android, platform filter everywhere, re-check per platform
  (one shared round counter), platform in exports, `ios` / `android` labels in the Jira CSV.
- Assignee: optional free-text name + "Mine" filter.

## Send to…
- One dialog from the dashboard (scope = current filters), the issue-list selection, or one issue.
- Task templates in `prompts/send/*.md`: create-jira, fix-in-cursor, dev-handoff, duplicates, standup-summary,
  client-summary. Templates hold the instructions; exports stay data-only.
- Actions: Copy (template + data as one text), Copy link (the filtered export URL), Download (md / csv / json).
- Handoff templates track sends with `issue.lastSentAt` / `lastSentTo`; "Only new or changed since last send" is on by
  default for create-jira.
- fix-in-cursor = one developer task per issue: screen, platform, element, description, expected specs, Figma frame
  link, crop image URL, issue link.

## Migration
Additive and safe: existing build shots, Reviewed marks and issue statuses → iOS; existing projects get iOS + Android.

## Tests
Unit tests for the per-platform rules, stats, exports and templates; DB tests for platform statuses and sends;
Playwright: toggle, per-platform review, per-platform status, Send to → Copy.

## Done when
- SPEC, API, PACKAGE-FORMAT, README "Use it" and the USE prompts are current.
- Migration applied to the dev branch; lint, typecheck, unit (incl. DB) and e2e green.
- Hand-off per `CLAUDE.md` as "B09:".
