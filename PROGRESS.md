# PROGRESS

Legend: `[ ]` not started · `[~]` in progress / blocked · `[x]` done

## Build prompts (run in order — one per chat)

| | Prompt | Title | Requires | Model | Effort | Plan mode |
|---|---|---|---|---|---|---|
| [~] | `prompts/B01-foundation.md` | Foundation: app, DB, Blob, auth, deploy | Vercel + Neon + Blob set up (README §2) | Opus 5.5 | high | **on** |
| [ ] | `prompts/B02-packager.md` | Packager CLI (Figma → package) | B01, `FIGMA_TOKEN` in `.env.local` | Opus 5.5 | high | **on** |
| [ ] | `prompts/B03-import.md` | Import wizard + projects | B01, B02 | Opus 5.5 | high | **on** |
| [ ] | `prompts/B04-step-view.md` | Step view, canvas, build shots, specs, navigation | B03 | Opus 5.5 | high | **on** |
| [ ] | `prompts/B05-issues.md` | Issues: pins, boxes, threads, statuses | B04 | Opus 5.5 | high | **on** |
| [ ] | `prompts/B06-map-dashboard.md` | Map modal, dashboard, rounds, re-check | B05 | Sonnet 5.5 | high | off |
| [ ] | `prompts/B07-outputs.md` | Exports, crops, brief, suggestions, Jira keys, API | B06 | Sonnet 5.5 | medium | off |
| [ ] | `prompts/B08-hardening.md` | QA, e2e, edge cases, polish, docs | B07 | Opus 5.5 | high | **on** |

## Usage prompts (any time after the build)

| Prompt | Where to run | Model | Effort |
|---|---|---|---|
| `prompts/USE-01-make-package.md` | Claude Code in this repo | Sonnet 5.5 | medium |
| `prompts/USE-02-review-with-claude.md` | Claude Code (visual review) or claude.ai (triage) | Opus 5.5 | high |
| `prompts/USE-03-jira-from-export.md` | Cursor or Claude with the Jira (Atlassian) connector | Sonnet 5.5 | medium |

## Decisions & deviations
<!-- Claude adds dated notes here: anything that differs from docs/SPEC.md and why. -->
- 2026-12-03 · B01 · **Next.js 16.5 without Cache Components.** create-next-app enables `cacheComponents` +
  `partialPrefetching` by default; every Snagboard page is per-request (cookies, live state), which under Cache
  Components forces Suspense boundaries/instant-navigation validation everywhere. We use the classic dynamic model
  (officially supported). Turbopack is the default bundler. `middleware` is now `proxy` in Next 16 — not used;
  `X-Robots-Tag` is set via `next.config.ts` `headers()`.
- 2026-12-03 · B01 · **DB driver = Neon HTTP** (`drizzle-orm/neon-http`) for app and migrations (`scripts/migrate.ts`
  uses drizzle's neon-http migrator on drizzle-kit-generated files). Interactive transactions are not available on
  HTTP: **B05** must get the next issue number atomically another way (e.g. a single `insert … select max(number)+1`
  with the unique index + retry, or `db.batch`). The WebSocket `Pool` driver works on Vercel but not through the
  cloud-session proxy, so it was not added.
- 2026-12-03 · B01 · Columns are snake_case in Postgres (drizzle `casing: "snake_case"`), camelCase in code.
  Added `projects.packageId` (needed for "Resume import" matching, SPEC §10) and an `id` on `auth_attempts`.
  Unique `(projectId, key)` on screens and categories. Issues/events FKs cascade only when a project is hard-deleted.
- 2026-12-03 · B01 · Team passcode via `x-snag-passcode` header also counts toward the 5-failures/10-min rate limit.
  Team cookie = `v1.<exp>.<HMAC-SHA256>`; `Secure` only in production so localhost works.
- 2026-12-03 · B01 · `/api/health`: `{ok}` for everyone; team gets `{ok, db, blob}` (503 if one fails).
- 2026-12-03 · B01 · Node pinned to 24.x (`engines`, `.nvmrc`) — the LTS line Vercel supports; the cloud container
  runs Node 22, which works. `NODE_USE_ENV_PROXY=1` needed for Node fetch in cloud sessions (README §5).
- 2026-12-03 · B01 · Added a small "Set your name" chip in the top bar (uses `NameGate`) so the name can be set or
  changed any time; the comment flow in B05 will open `NameGate` before the first save.
- 2026-12-03 · B01 · `vercel.json` pins `framework: nextjs` + `buildCommand: npm run vercel-build` (the Vercel project was
  created on an empty repo, so its preset was "Other"). Blob store uses OIDC for Vercel projects; `BLOB_READ_WRITE_TOKEN`
  was added manually in Vercel (all envs) because `handleUpload()`, cloud sessions and the packager need it — don't revoke it.
- 2026-12-03 · B01 · Kept the `AGENTS.md` that Next writes (points agents at the bundled Next 16 docs in
  `node_modules/next/dist/docs/`).

## Log
<!-- Claude adds one line per finished prompt: date · prompt · commit · note -->
- 2026-12-03 · B01 · [~] **Vercel preview build fails** (logs not visible from the session; local build/tests pass) · Foundation: Next 16.5 app, Drizzle schema + first migration (applied to the dev
  branch), Blob health, team unlock/lock, name gate, shared schemas, 28 unit + 4 e2e tests green.
