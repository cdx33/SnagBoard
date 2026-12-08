# B12 — "Export for Claude" and write-back

**Model** Opus 5.5 · **Effort** high · **Plan mode ON** (show the `docs/SPEC.md` and `docs/PACKAGE-FORMAT.md` diffs first).
**Read**: `docs/SPEC.md`, `PROGRESS.md` decisions, `docs/PACKAGE-FORMAT.md`, `docs/API.md`.

## Goal
The app still makes no AI calls. Give Claude (claude.ai Projects / chats, Claude Code, Cursor) complete, unambiguous,
token-efficient data, and a safe way back in.

## Features
1. **Export for Claude** button (dashboard, issue list, ⋯ menu) → dialog: scope (all / current filters / platform /
   category / feature / round / mine), mode (Full · Compact · Changes since last Claude export · Changes since <date or
   round>), include images, max size hint. Output = one ZIP `snagboard-<project>-<yyyymmdd-hhmm>.zip`:
   - `README.md` — data only: what this is, as-of time, round, scope, data dictionary (statuses incl. per-platform,
     rounds/persisting/not re-checked, severity meanings, issue types, features, IDs and link formats), file list.
   - `overview.md` — headline numbers + tables from the stats service: open by platform × severity, by category, by
     feature, by type, by assignee; review progress per platform; per-round opened/resolved/persisting; feature coverage;
     top 10 screens by open issues. Numbers must come from `src/server/stats.ts`.
   - `issues.md` — category → screen → issue (snag-report format + platform statuses, feature, type, expected specs,
     assignee, duplicateOf, Jira key, latest reply, image file names).
   - `activity.md` — events in scope, newest first, grouped by day.
   - `data.json` — everything above machine-readable (`snag-claude-export@1`, validated in tests).
   - `images/screens/<screenKey>-<platform>.png` (opt-in) and `images/issues/SNAG-<n>.png` (issue cards).
   Compact mode: no screen images, cards only for P1/P2, shorter issues.md. Estimate before generating; warn above 25 MB.
   Server-side streaming; record `lastClaudeExportAt` per project.
2. **Live link** `/p/[slug]/claude.md` (+ `/api/p/[slug]/claude.json`) = README + overview + compact issues + last 7
   days of activity, with absolute card URLs. Cache 60 s.
3. **Duplicates**: `issue.duplicateOf`; "Mark as duplicate of #…" in the thread; collapse under the original in lists;
   excluded from counts; shown in exports.
4. **Paste changes from Claude** (`snag-changes@1`, extends Paste suggestions / Jira keys): zod, preview table with
   warnings, apply on confirm, events with source "claude" + note, one Undo per batch, same endpoint for the API.
5. **prompts/send/**: `claude-project-update`, `triage` (returns `snag-changes@1`); every template says which export it
   expects. `docs/CLAUDE-PROJECT.md`: Project instructions, Knowledge, refresh each round, round-trip.
6. **Token efficiency**: issue cards (design + build crop side by side, pins on both, caption, ≤ 1200 px) are the
   default visual; full screens opt-in; estimate "≈ N tokens · X issue cards · Y screens" (text ≈ chars/4, image ≈
   1,200 tokens); presets Triage (compact) · Round report · Full archive; issues.md names each card under its issue;
   never the same image twice; the live link uses card URLs.

## Tests
data.json schema; overview numbers = dashboard numbers; card layout coordinates (pins on both crops); estimate formula;
presets; changes-since filter; paste-changes preview + apply + undo; duplicates excluded from counts.

## Done when
Lint, typecheck, unit (incl. DB) and e2e green; PROGRESS updated; PR open with a "what to try" list including one
full round-trip with a real Claude chat.
