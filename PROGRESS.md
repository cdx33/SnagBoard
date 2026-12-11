# PROGRESS

Legend: `[ ]` not started · `[~]` in progress / blocked · `[x]` done

## Build prompts (run in order — one per chat)

| | Prompt | Title | Requires | Model | Effort | Plan mode |
|---|---|---|---|---|---|---|
| [x] | `prompts/B01-foundation.md` | Foundation: app, DB, Blob, auth, deploy | Vercel + Neon + Blob set up (README §2) | Opus 5.5 | high | **on** |
| [x] | `prompts/B02-packager.md` | Packager CLI (Figma → package) | B01, `FIGMA_TOKEN` in `.env.local` | Opus 5.5 | high | **on** |
| [x] | `prompts/B03-import.md` | Import wizard + projects | B01, B02 | Opus 5.5 | high | **on** |
| [x] | `prompts/B04-step-view.md` | Step view, canvas, build shots, specs, navigation | B03 | Opus 5.5 | high | **on** |
| [x] | `prompts/B05-issues.md` | Issues: pins, boxes, threads, statuses | B04 | Opus 5.5 | high | **on** |
| [x] | `prompts/B06-map-dashboard.md` | Map modal, dashboard, rounds, re-check | B05 | Sonnet 5.5 | high | off |
| [x] | `prompts/B07-outputs.md` | Exports, crops, brief, suggestions, Jira keys, API | B06 | Sonnet 5.5 | medium | off |
| [x] | `prompts/B08-hardening.md` | QA, e2e, edge cases, polish, docs | B07 | Opus 5.5 | high | **on** |
| [x] | *(ad-hoc, no prompt file)* B0R | Storage: Vercel Blob → Cloudflare R2 | B08, R2 bucket + token (README §2) | Opus 5.5 | high | **on** |
| [x] | `prompts/B09-platforms-send.md` | Platforms (iOS / Android) + "Send to…" handoff | B0R, working `DATABASE_URL` | Opus 5.5 | high | **on** |
| [x] | `prompts/B10-inspect-polish.md` | Inspect & polish: Inspector, measure, colour picker, overlay Align, issue types | B09, working `DATABASE_URL` | Opus 5.5 | high | **on** |
| [x] | *(ad-hoc, no prompt file)* B10.1 | Step view fixes + UX pass: platform toggle, Align panel, two-platform review, toolbar, help, tips, control audit | B10 | Opus 5.5 | high | **on** |
| [x] | `prompts/B11-features-checklist.md` | Features, integrations & states checklist | B10.1 | Opus 5.5 | high | **on** |
| [x] | `prompts/B12-export-for-claude.md` | Export for Claude, duplicates & Paste from Claude (write-back) | B11 | Opus 5.5 | high | **on** |
| [x] | `prompts/B13-journey-guidance.md` | Project journey & guidance UX (journey, next step, timeline, screen status, activity, guide) | B12 | Opus 5.5 | high | **on** |
| [x] | `prompts/B14-claude-hub.md` | Getting-started guide, Claude setup wizard, live hub, visual facts | B13 | Opus 5.5 | high | **on** |
| [x] | *(ad-hoc, no prompt file)* B15.1 | Claude can fetch the hub: robots.txt allows `/c/` for Claude-User, honest Test hub, responsive wizard | B14 | Sonnet 5.5 | low | off |
| [x] | `prompts/B15-design-context-lightbox.md` | Design context from Figma (Design notes) + Lightbox, hover preview, thumbnail sizes | B14 | Opus 5.5 | high | **on** |
| [x] | *(ad-hoc, no prompt file)* B15.2 | Duplicate project (team): rows + server-side R2 file copy, progress, resumable | B14, migration 0010 | Sonnet 5.5 | medium | off |
| [x] | *(chat prompt, no file)* B16 | Precise element targeting: Figma element tree, hover/levels/snap/build mapping, element in issues + outputs | B15, migration 0012 | Opus 5.5 | high | **on** |
| [x] | *(chat prompt)* B17 | Simpler comment form, Fix in Cursor tasks + Cursor rules, unconfirmed auto data, mark screen as duplicate | B16 merged, migration 0013 | Opus 5.5 | high | **on** |
| [x] | *(chat prompt)* B18 | Stitch 2–6 screenshots into one long build shot (tray, seams, sticky bars, re-stitch); Fit width on long screens | B17 merged, migration 0014 | Opus 5.5 | high | **on** |
| [x] | *(chat prompt)* B18.2 | Stitch fix: "One of the files isn't an image we can read" — decode fallbacks, sRGB canvas, named errors, worker + main-thread fallback, WebKit e2e | B18 | Sonnet 5.5 | medium | **on** |
| [x] | *(chat prompt)* B18.3 | Stitch fix: "A requested file or directory could not be found" — files from paste / drop / picker are read into memory inside the event; test-DB safety rule | B18.2 | Sonnet 5.5 | medium | off |
| [x] | *(chat prompt)* B19 | Fix with Venn proposal (replaces Fix in Cursor): Venn store setting, concise `snag-tasks@8` tasks with platform + options, Venn Cursor rules, proposal-link write-back | B18.3, migration 0015 | Opus 5.5 | high | **on** |

**The build is complete (B01–B08).** B0R (R2 storage) is done and verified in production. B09 (platforms + Send to…),
B10 (inspect & polish) and B10.1 (step-view fixes + UX pass) are built; since B10.1 their DB unit tests and the whole e2e
suite run green on a **local Postgres** (`scripts/local-db.sh`, README §5) and, on 2026-12-07, against the production Neon
database (migrations 0000–0005 already applied there; test projects cleaned up). The cloud environment's `DATABASE_URL`
still points at an old endpoint — update it (ideally to a Neon `dev` branch). From here on, use the usage prompts below.

## Usage prompts (any time after the build)

| Prompt | Where to run | Model | Effort |
|---|---|---|---|
| `prompts/USE-01-make-package.md` | Claude Code in this repo | Sonnet 5.5 | medium |
| `prompts/USE-02-review-with-claude.md` | Claude Code (visual review) or claude.ai (triage) | Opus 5.5 | high |
| `prompts/USE-03-jira-from-export.md` | Cursor or Claude with the Jira (Atlassian) connector | Sonnet 5.5 | medium |
| `prompts/USE-04-integrations-catalogue.md` | Claude chat with the client's integrations spreadsheet → catalogue CSV | Sonnet 5.5 | medium |
| `docs/CLAUDE-PROJECT.md` (B12, B14 wizard + hub) | claude.ai Project or chat: Export for Claude → Claude → Paste from Claude | Opus 5.5 | high |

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
- 2026-12-03 · B02 · **Variant similarity = Pearson correlation** (user approved), not `1 − meanAbsDiff/255`: the spec
  formula scored unrelated screens 0.94–0.98 (shared background), e.g. MENU - SHOP ↔ SMART SEARCH 0.946 > 0.90.
  Same region and threshold 0.90; real pairs ≥ 0.96, wrong ones ≤ 0.28. Numbers recorded in `docs/PACKAGER.md`.
- 2026-12-03 · B02 · Images are requested with `use_absolute_bounds=true` (frame shadows otherwise widen renders to 830 px).
- 2026-12-03 · B02 · Scan fetches non-archive sections again at `depth=2` (label frames inside sections). Cache lives in
  `.packager-cache/<fileKey>/<version>/`. Display names are made unique across *all* detected screens (incl. include:false),
  so toggling `include` never creates clashes; build rejects a scan file whose edits create duplicate names.
- 2026-12-03 · B02 · Screens with `include: false` (and any whose image Figma fails to export) are listed in the manifest's
  `excluded` with their reason. Empty categories are dropped and order renumbered at build.
- 2026-12-03 · B02 · New shared contracts for B03: `shared/inbox-schema.ts` (`info.json`: packageId, name, fileName,
  createdAt, screens, size, figmaUrl, **url** = public zip URL), `shared/package-validate.ts` (full package check, env-neutral)
  and `shared/image-size.ts` (PNG/WebP header reader). The import wizard should reuse them.
- 2026-12-03 · B02 · The CLI re-spawns itself with `NODE_USE_ENV_PROXY=1` when an HTTPS proxy is set (cloud sessions),
  so no env prefix is needed. Deps: `sharp`, `jszip` (dependencies), `p-limit` (dev).
- 2026-12-03 · B03 · **`projects.importPlan` (jsonb, nullable)** — not in SPEC §4. Holds the resolved screen list (key,
  category, position, variant) while `status = importing`; cleared on finish. Resume therefore never re-asks the choices,
  and `finish` checks every planned screen is registered. Plus a partial unique index on `package_id` where
  `status = 'importing'`, so two parallel starts of the same package can't create two projects (migration `0001`).
- 2026-12-03 · B03 · Re-importing a package whose project is already **ready** is allowed (user decision): the Summary step
  says "already imported as X — Open it" and Import makes a separate project. An *unfinished* import of the same package
  is always continued with its earlier choices (Summary offers "Resume import"; `POST /api/projects` returns it too).
- 2026-12-03 · B03 · Choice rules: pairs first, then duplicates among what's left ("Keep first" = first remaining in
  project order; options Keep first / Keep all). Only "Both" sets `variantKind`/`variantGroupKey`; if one side of a Both pair
  is unticked on the Screens step, the other becomes a normal screen. Positions = chosen category order, then package order.
  Categories with no screens are not created.
- 2026-12-03 · B03 · Blob layout `projects/<projectId>/{screens,thumbs,annotations}/<key>.<ext>` (same as in the zip), public,
  no random suffix, `allowOverwrite` for resume. The token route only issues tokens (no `onUploadCompleted`); it checks team
  cookie + same origin, the exact path pattern, `clientPayload.projectId`, project still `importing`, content types and sizes
  (image 50 MB, thumb 2 MB, annotations 10 MB). Register validates that every URL is on this store under the project prefix.
- 2026-12-03 · B03 · Screens are registered every 10 uploaded screens, so a closed tab re-uploads at most ~13 screens.
  The **inbox copy is deleted by `finish`** (server-side, best effort) whichever source was used. Delete project = Blob prefix
  delete, then a hard row delete (cascade). Archive/restore and rename use `version` (409 on mismatch). Archived projects are
  listed in an "Archived" group with Restore.
- 2026-12-03 · B03 · Playwright passes `HTTPS_PROXY` to Chromium (bypass localhost) because the browser uploads straight to
  Blob. Inbox zips download in the browser from the public Blob URL (CORS `*`, checked).
- 2026-12-03 · B03 · `/p/[slug]` is a plain screen list grouped by category until B04 (the "open the first step" redirect
  lands there for now).
- 2026-12-03 · B04 · **Entry decision on the server via a cookie mirror.** The step view writes `localStorage["snag:last:<slug>"]`
  *and* cookie `snag_last` (path `/p/<slug>`, 1 year); `/p/[slug]` reads the cookie and redirects (no blank first paint).
  Resume adds `?resumed=1` → toast "Resumed where you left off · Go to start" (start = first screen), param stripped.
- 2026-12-03 · B04 · Screen changes after the first server render are client-side (`history.pushState`, which Next 16 syncs
  with `usePathname`): the light screen list (incl. image/annotation URLs + current build shot) ships with the page and
  polls `GET /api/p/[slug]/screens` every 10 s while visible. Browser back/forward works.
- 2026-12-03 · B04 · **Reviewed is idempotent** (`POST …/s/[key]/reviewed {reviewed}` sets the state, no `version`/409).
  Reviewing the last unreviewed screen sets `firstPassCompletedAt` once + `first_pass_completed` event (`data.auto = true`).
- 2026-12-03 · B04 · Build shots: `/api/blob/upload` now has two branches — import files (team, project importing) and
  `projects/<id>/build/<key>-<ts>.(png|jpg|webp)` for **link holders** (`clientPayload {slug}` must match the project; project
  not importing; screen exists; PNG/JPEG/WebP ≤ 15 MB). Width/height come from the browser (decoded image); the server checks
  the URL is on our store under `build/<key>-`. `uploadedBy` = `snag_name` cookie.
- 2026-12-03 · B04 · Placeholders until B06: `/p/[slug]/dashboard` shows only the first-pass card; Map (`M`) is a plain
  screen list by category (✓ reviewed, camera if a build shot) that jumps to a screen.
- 2026-12-03 · B04 · Extra shortcut `O` = Overlay (not in SPEC). Canvas owns `+ = - 0 H S O` and Space-drag; the step owns
  `← → R M ?`. Prefs (zoom, sync, overlay, opacity, difference, legend, specs overlay, panel open/tab) live in
  `localStorage["snag:prefs:<slug>"]`. The specs legend can be hidden (toolbar). Clicking a colour used only on shapes shows
  "No text layer uses this" (annotations only have boxes for text layers).
- 2026-12-03 · B04 · Pin slot for B05: `ScreenCanvas` `renderLayer(target, size)` draws on top of each image;
  `useCanvasCoords()` (`toNormalized`, `toClient`, `getRect`, `zoom`, `frame`) + pure helpers in `src/lib/step/coords.ts`.
  The Hand tool state is local to the canvas; B05 lifts it when adding the Comment tool.
- 2026-12-03 · B04 · Added `swr` (SPEC §3 stack). `withRetry` moved to `src/lib/retry.ts`. Below 900 px the step is
  read-only (single image with Design/Build switch, panel below, no uploads/Reviewed).
- 2026-12-03 · B05 · **Issue numbers come from a counter column `projects.lastIssueNumber`** (not in SPEC §4; migration `0002`,
  backfilled from `max(issues.number)`). Create is one statement: `WITH n AS (UPDATE projects SET last_issue_number = +1 …
  RETURNING) INSERT INTO issues … (SELECT … FROM n)`. The project row lock serialises concurrent creates without retries
  (Neon HTTP has no interactive transactions); numbers are never reused. B07's bulk suggestions can bump it by N.
- 2026-12-03 · B05 · API: `GET/POST /api/p/[slug]/issues` (filters `screen, status, severity, category, round, source, hasJira`;
  default every non-deleted status), `GET/PATCH/DELETE …/issues/[n]` (PATCH body `{version, elementName?, body?, severity?,
  geometry?: {x,y,w,h}, status?, restore?}` — one event per kind of change; DELETE `{version}`), `POST …/[n]/accept|reject`
  `{version}`, `POST …/[n]/replies`, `DELETE …/replies/[id]` + `PATCH …/replies/[id] {restore:true}` (undo; no event type
  exists for reply deletes). 409 bodies carry `latest`. Creating/replying without a `snag_name` cookie → 422.
- 2026-12-03 · B05 · `resolvedAt/resolvedBy` are set on → `resolved` and cleared on → `open`/`wont_fix`. Status, move and
  delete/reject all have Undo toasts (8 s); Accept has none. Events are written right after the versioned update.
- 2026-12-03 · B05 · **Overlay mode: new comments go on the build shot** (the image on top); below a shorter build, on the
  design. Pins of both images stay clickable (markers are `z-10`).
- 2026-12-03 · B05 · Canvas filter (toolbar) defaults to **All** so resolved pins stay visible as green ✓; the side-panel
  list defaults to **Open**. "Open" includes `suggested`. Both remembered in `snag:prefs:<slug>`. The open issue is always drawn.
- 2026-12-03 · B05 · Tool state moved from `ScreenCanvas` to the step (`C` comment, `H` hand). The issue layer listens on the
  image stage itself so the specs-overlay hover keeps working; box interiors stay clickable (boxes move by their badge/edges,
  resize from 3 corners — the badge sits on the 4th). A press with a thread open only closes it; a press with a typed draft
  asks "Discard this comment?" (also when leaving the screen). After a failed create the draft reopens with its text.
- 2026-12-03 · B05 · `?issue=N` for an issue on another screen navigates there; on an older build shot it switches the view to
  that shot. The URL follows the open thread via `history.replaceState`. The step page server-renders the first screen's issues.
- 2026-12-03 · B05 · Vitest aliases `server-only` to a stub; `tests/unit/issues-db.test.ts` runs against `DATABASE_URL` with a
  throw-away project (hard-deleted after) and is skipped without database env vars.
- 2026-12-03 · B06 · **Stats = `src/server/stats.ts`**: pure `computeStats` / `computeMap` over rows + DB wrapper `loadStatsRows`
  (one query set for dashboard, map and re-check). "Resolved this round" = issues now `resolved` with a `status_changed → resolved`
  event since the current round began (latest `round_started` event, or project creation in round 1).
- 2026-12-03 · B06 · **Re-check progress "23 / 40"**: total = open issues from earlier rounds + earlier-round issues fixed in this round;
  done = Persisting + those fixed. So the total stays steady when someone clicks Fixed. SPEC §5 doesn't define it; this is the reading that
  matches "re-checked 23 / 40 open issues".
- 2026-12-03 · B06 · **Re-check API**: "Still there" = `POST /api/p/[slug]/issues/[number]/still-there {version}` (sets
  `lastConfirmedRound`); "Fixed" = the existing PATCH `status: resolved` (so it keeps its Undo toast). No new event type (that would need a
  DB enum migration): "Still there" is logged as `issue_edited` with `data.recheck = "still_there"`. `GET /api/p/[slug]/recheck` returns
  progress + the screens still pending.
- 2026-12-03 · B06 · **New team-only routes** (cookie or `x-snag-passcode`): `POST /api/p/[slug]/rounds {fromRound}` (409 if the round already
  moved on, so a double click can't skip one) and `POST /api/p/[slug]/first-pass` ("Finish first pass now", `data.auto = false`).
  `POST …/s/[key]/reviewed` now also returns `firstPassJustCompleted` + `issueCount`; the one-time "First pass complete — N issues found"
  dialog shows only for the person whose click completed it (others see the dashboard unlock).
- 2026-12-03 · B06 · **Map**: `GET /api/p/[slug]/map` (compact keys: `n/e/b` lines, `els` for search) is preloaded 1.5 s after the step opens
  and revalidated on open. Thumbs `loading=lazy`, cards `content-visibility:auto`. Size S/M/L is `mapSize` in `snag:prefs:<slug>`.
  A 150-screen mocked payload opened in ~250 ms (dev build, incl. Playwright overhead). Clicking an issue line goes through
  `requestOpen(n)` in the issue workspace, so another screen / build shot is handled by the existing `?issue=` logic.
- 2026-12-03 · B06 · **Re-check mode** = `?recheck=1` on any step (kept while navigating). Prev/next only visit screens with not-yet-re-checked
  open issues (wrapping); the list sits above the Issues/Specs tabs; the Reviewed button is replaced by the progress pill + "Exit re-check"
  (→ dashboard). When nothing is pending → toast + dashboard. Below 900 px (read-only layout) the mode is ignored.
- 2026-12-03 · B06 · **Dashboard**: server-rendered; filters live in the URL (SPEC §9 names + `group=persisting|not_rechecked|new` for the tiles and
  `q` for search; default `status=open`). Before the first pass the sections are visible but `inert` and greyed. Re-rendered from the server
  every 10 s while visible (`router.refresh`). Outputs buttons are disabled "Coming in B07"; Jira keys already show as chips when set.
- 2026-12-03 · B06 · Project entry is unchanged: SPEC §6 puts "resume where you left off" before "dashboard after the first pass", so a browser
  with a remembered screen still resumes on it; a fresh browser lands on the dashboard.
- 2026-12-04 · B07 · **Exports never contain suggestions** (SPEC §5): `status=all` = open + resolved + won't fix, `status=suggested`
  gives an empty export, the Suggested counter is the only place they show. Default `status=open`. The shared parser is
  `src/server/exports/query.ts`; `brief.md` takes the same filters. The dashboard's `group` and `q` filters are not applied to exports
  (the Outputs card says which filters are).
- 2026-12-04 · B07 · **Renderers are pure** (`src/lib/exports/`: report, csv, json, brief, compare/crop geometry, specs) over one
  `ExportDataset`; `src/server/exports/data.ts` loads it (reuses `loadStatsRows`/`computeStats` for the whole-project counts, fetches the
  annotation JSON of screens that have issues for "Expected (design specs)", 6 at a time, failures just mean no "Expected" line).
  Snapshots for `export.md`, `export.csv` and `brief.md` are committed in `tests/unit/__snapshots__/`.
- 2026-12-04 · B07 · **"Expected (design specs)" on build-shot issues** only when the shot's shape is within 15 % of the design's
  (the same threshold as the aspect warning), because the build position is then mapped to frame units by the shared width; otherwise none.
- 2026-12-04 · B07 · **CSV**: Description starts with a fixed `Element: …` label (never user text), any cell that would start with `= + - @`
  gets a leading `'` (spreadsheet formula injection), Summary is capped at 255 (Jira's limit) and has no SNAG id (that is its own column),
  one label per row `snag-<slug>-<n>`. CSV is served as an attachment; md/json/brief inline. The dashboard buttons use `<a download>`.
- 2026-12-04 · B07 · **Images**: `crop.png` = box (or 600 design px around a pin) + 40 image-px padding, boxes under 200 px are widened,
  output ≤ 1600 px, marker in the severity colour. **No text is drawn with system fonts** (a serverless runtime has none): `compare.png`
  labels ("DESIGN", "BUILD", "NO BUILD SHOT") use a tiny built-in 5×7 pixel font as an overlay inside the tile, so tiles stay ≤ 1600 px high;
  crops have no number badge. sharp applies `composite` after `resize`, so resizing is a separate step (found by the render tests).
  A shorter compare column is padded grey; tile count comes from the taller column (header `X-Tile-Count`).
- 2026-12-04 · B07 · **Suggestions paste is lenient per entry** (shared `parseSuggestions` in `shared/suggestions-schema.ts`, plus a ```json fence
  is stripped): bad entries, unknown screen keys, build target without a build shot and boxes outside the image are listed and skipped, the
  rest is added. A paste for another project (`project` ≠ slug) is a 422 as a whole; if nothing can be added it is a 422 with `error.skipped`.
  `POST …/suggestions?dryRun=1` returns the preview rows the dialog shows (not in SPEC). Author is "Claude", round = the round at paste time
  (accepting later keeps it). Numbers: one statement bumps `projects.last_issue_number` by N and inserts N rows (no gaps, no reuse).
  Allowed for link holders (browser, same origin) *or* the passcode header — the dialog is a link-holder feature (SPEC §2) while the
  write API is for scripts (SPEC §9).
- 2026-12-04 · B07 · **Jira keys**: `PATCH …/issues/[n]` now accepts passcode **or** browser origin; `jiraKey` needs team (cookie or header) and is
  the only change allowed without `version`. New team route **`POST /api/p/[slug]/jira-keys {keys:{"12":"ABC-123", "13":null}}`** for the
  dialog (one request, one `jira_keys_set` event; unknown numbers come back in `missing`) — not in SPEC, documented in `docs/API.md`.
  Keys are upper-cased and checked (`ABC-123`). The dialog also reads `12: ABC-1`, `SNAG-12,ABC-1` and `{"#12":"ABC-1"}`.
- 2026-12-04 · B07 · **Bulk accept**: team-only `POST /api/p/[slug]/s/[key]/accept-suggestions` ("Accept all on this screen"), shown on the
  dashboard's Suggested list (tile → `?status=suggested`, grouped by screen). Single accept/reject stay link-holder (SPEC §5).
  The step view's ⋯ menu has "Paste Claude suggestions" too (hidden in the read-only layout).
- 2026-12-04 · B08 · **Archived = read-only** (user decision; SPEC didn't say). `requireWritableProject` → 409 "This project is archived —
  ask your team to restore it." on every write route (incl. team ones and build-shot upload tokens); all GETs and exports keep working.
  Step view and dashboard show an "archived, read-only" note and hide write controls (re-check, new round, paste dialogs, bulk actions).
- 2026-12-04 · B08 · **Delete screen** (SPEC §2, team, user approved): step ⋯ menu → confirm naming the issue count → soft delete
  (`screens.deletedAt`) with an 8 s Undo (`POST …/s/[key]/restore`). Its issues stay in the DB but drop out of steps, map, counts, exports
  and Jira-key pastes (every issue query now also checks `screens.deletedAt`). Deleting the last unreviewed screen completes the first
  pass (`maybeCompleteFirstPass`, shared with Reviewed). No event: SPEC §4 has no screen-deleted type (same as reply deletes). No `version`
  on delete/restore (idempotent: a second delete is a 404).
- 2026-12-04 · B08 · **Bulk reject** (team, user approved): `POST …/s/[key]/reject-suggestions` next to the existing accept route; both take
  `{undo:[numbers]}` for the 8 s Undo toast, which only reverts issues still exactly as the bulk action left them (claude source only).
  Bulk decisions skip `version` checks (they only touch `suggested` rows). `acceptSuggestionsOnScreen` → `decideSuggestionsOnScreen`.
- 2026-12-04 · B08 · **Body limits** (SPEC §12 413): `parseJson` reads through `readJsonLimited`, which counts real bytes (a missing or wrong
  `Content-Length` can't skip it). 64 KB default, 1 MB for suggestions and project create, 2.5 MB for import screen batches. An empty body
  parses as `undefined` (bulk routes accept it). Screen batches reject duplicate keys (400, was a raw 500); the upsert bumps `version`.
  `/api/blob/upload` validates its body with zod (token requests only).
- 2026-12-04 · B08 · **Unlock rate limit is race-free**: one `db.batch` transaction takes a per-IP advisory lock, records the attempt as a
  failure, then counts; a right passcode flips the row to `ok`, a blocked try is removed. 8 parallel bad guesses → at most 5 compared.
- 2026-12-04 · B08 · **Polling via ETags instead of slimmer payloads** (deviation from the review list item "slim screens poll"): one indexed
  query (`projectRevision`: newest change + live counts of issues, screens, replies, build shots, events, plus project version/status and
  the deploy SHA) gives a weak ETag on every polled GET (`screens`, `map`, `recheck`, issue list, one issue, new `GET …/revision`). The
  client's GETs use `cache: "no-cache"`, so an unchanged poll is that one query + an empty 304 and no list/stats queries. The dashboard
  checks `…/revision` every 10 s and only then calls `router.refresh()`. `getProjectBySlug` is wrapped in React `cache()`.
- 2026-12-04 · B08 · **crop.png keeps its URL** (PACKAGE-FORMAT links stay as they are) but is `public, no-cache` with an ETag on the issue's
  `version` instead of `max-age=300`, so a moved issue never shows an old crop; an unchanged one is a 304 without running sharp.
- 2026-12-04 · B08 · **No `loading.tsx`**: it would stream a skeleton before the real page (SPEC §6: no spinner-only first paint). Instead
  links that load a server page show a small spinner (`LinkPending`, Next's `useLinkStatus`) and the dashboard list dims while a filter loads.
- 2026-12-04 · B08 · Keyboard/focus: a thread opened from the keyboard (focused list row or pin, `:focus-visible`) moves focus in and gives
  it back on close; closing a thread (Esc, click outside, another pin, leaving the screen) with typed edit/reply text asks "Discard your
  changes?". `Segmented` is a real radio group (one tab stop, arrows/Home/End, which no longer trigger ← → screen navigation). `?` also
  opens the shortcut sheet on the dashboard. The Issues tab badge counts open + suggested (same rule as the "Open" filter).
- 2026-12-04 · B08 · Polish: one green for done/resolved/reviewed (was emerald + green); "Still there" is neutral (was P2 amber), Jira chips
  neutral mono (were P3 blue); `title` on truncated names; inset focus rings on list rows and map cards; archive has an Undo toast; the last
  screen's footer says what's next (unreviewed screens left, or open the dashboard); clearer empty/not-found/error/import-unfinished copy.
- 2026-12-04 · B08 · Tests: shared e2e helpers live in `e2e/helpers.ts`; `e2e/journey.spec.ts` runs the whole team flow on the sample;
  `e2e/hardening.spec.ts` covers permissions (team-only routes → 401 for link holders, scripts without passcode → 403; it never sends a
  wrong passcode, so it can't lock out the test IP), 413s, delete screen + Undo, archived read-only, focus and ←/→ on filters. The step
  root carries `data-screen-key` so tests can wait for the new screen: the URL changes (`pushState`) a moment before the screen renders.
- 2026-12-04 · B08 · Measured on the real 87-screen project (production build in the cloud session, remote Neon over HTTP): unchanged
  polls answer 304 with 0 B (~215 ms, was a 69 KB screens list each time); step first load ~1.0–1.5 s, next screen 49 ms, map open with
  87 cards 114 ms, typing in map search 78 ms, dashboard ~1.2 s. The first import of that package stopped on 3 uploads (network) and
  finished on Resume as designed.
- 2026-12-04 · B0R · **Files moved from Vercel Blob to Cloudflare R2** (user request; SPEC §3 updated). Adapter `src/server/storage`
  (`types.ts` interface, `r2.ts`, `local.ts`, pure `create.ts` shared with the packager, `server-only` `index.ts` → `getStorage()`).
  `STORAGE_DRIVER` defaults to `local` unless `NODE_ENV=production`; `local` is refused when `VERCEL` is set. Keys and layout are
  unchanged (`projects/<id>/{screens,thumbs,annotations,build}/…`, `inbox/<packageId>/<file>`); DB rows keep absolute public URLs and
  `keyFromUrl` replaces the Blob host check. Server-side reads (exports) still `fetch` the public URL.
- 2026-12-04 · B0R · **Uploads = presigned PUT** from `POST /api/uploads` (replaces `/api/blob/upload`, same auth branches). The SDK
  client uses path-style URLs (one host to allow) and `requestChecksumCalculation: WHEN_REQUIRED` (otherwise it adds CRC32 query
  params a browser PUT can't satisfy). `content-type` + `content-length` are signed headers, so R2 enforces type and exact size;
  build shots also sign `If-None-Match: *` (was `allowOverwrite: false`). Uploads ≥ 8 MB no longer use multipart (one PUT handles
  up to 5 GB; limits stay 50 MB / 15 MB). New error code `precondition_failed` (412) for the local driver's no-overwrite case.
- 2026-12-04 · B0R · **Local driver**: files in `./.storage` (git-ignored), `GET/PUT /api/storage/[...key]` (404 unless local). PUTs carry
  an HMAC (SESSION_SECRET) over key, type, size, overwrite flag and a 10-min expiry, mirroring R2. Public base `STORAGE_LOCAL_URL`
  (default `http://localhost:3000/api/storage`; Playwright sets its port). e2e no longer proxies Chromium (no external uploads).
- 2026-12-04 · B0R · **Inbox in the DB**: table `inbox_packages` (migration `0003`, applied to the dev branch). The packager (user decision:
  the session DB is the dev branch, so it must go through the production app) checks `GET <SNAGBOARD_URL>/api/inbox` with the passcode,
  uploads the zip via the adapter (default driver `r2`), then `POST /api/inbox` (new, team/passcode), which checks the URL is this store's
  `inbox/<id>/<file>` and the stored size matches; on failure the zip is removed. Unreachable app / 401 / 429 → exit 1 with a clear message.
  Delete = row + prefix. `info.json` is gone. Packages published to Blob before this are not listed (no real data yet — user).
- 2026-12-04 · B0R · Health JSON is `{ok, db, storage}` (was `blob`); R2 check = 1-key ListObjects (works with an object-scoped token).
  CORS rule lives in `docs/r2-cors.json` (`*`, GET/HEAD/PUT, `content-type`/`if-none-match`); `npm run storage:cors` applies it with
  an admin token (the session token can't — paste it in the dashboard). Historical prompts B01–B03 still mention Blob (left as written).
- 2026-12-04 · B0R · ~~Blocked: live R2 check~~ **Resolved:** the bucket is in the **EU jurisdiction**, whose S3 API only answers on
  `https://<R2_ACCOUNT_ID>.eu.r2.cloudflarestorage.com` (the default host returned AccessDenied / NoSuchBucket). New optional env
  `R2_JURISDICTION` (`eu` | `fedramp`, validated, case-insensitive) picks that endpoint for the S3 client, presigned URLs, the packager and
  `storage:cors`. New `npm run storage:smoke` (list → presigned PUT → 412 on re-PUT → head → public GET → delete) passed against the real
  bucket from the cloud session with `R2_JURISDICTION=eu`. Vercel needs `R2_JURISDICTION=eu` in Production **and** Preview.

- 2026-12-04 · B0R · **Previews:** Neon preview branching hits the free plan's branch limit ("Branch limit reached" while creating
  a database branch, so preview deployments failed in ~1 s). Preview deployments should use the Neon dev branch (`DATABASE_URL` for
  Preview = dev connection string, preview branching off). B0R was therefore verified in **production** (README §2 and §6 updated).
- 2026-12-04 · B09 · **Per-platform issue state in one jsonb column** `issues.platform_state` (`{ios?, android?: {status,
  resolvedAt, resolvedBy, lastConfirmedRound, place?}}`) instead of a child table: no joins on every list/stat, and Neon HTTP
  has no interactive transactions to keep two tables in step. The overall `status` is derived (`deriveStatus`) and also stored,
  so existing indexes and filters keep working. All logic goes through `src/lib/issues/platforms.ts`.
- 2026-12-04 · B09 · **Migration `0004_platforms` is additive only.** Old `screens.reviewed_at/by` and `issues.last_confirmed_round /
  resolved_at / resolved_by` stay (marked `@deprecated`, no longer read or written); a later migration drops them. Reason: the
  production migration runs while the old deployment still serves, and dropping in the same run would make drizzle-kit ask an
  interactive rename question. Backfill: reviewed → iOS, build shots → iOS (`platform` default `ios` kept for the deploy window),
  `platform_state = {"ios": …}` from the old columns. **Merge when nobody is mid-review**: during the few minutes between the
  migration and the new deployment, Reviewed marks and statuses set by the old code are not seen by the new code.
- 2026-12-04 · B09 · **Pin placement per platform** (`placeOn`): a build issue sits at its creation position on the creating
  platform's shot; on the other platform it uses its own `place` once dragged there, else the same relative position on that
  platform's current shot. Design pins are shared. Resolving / re-checking act on the shown platform only.
- 2026-12-04 · B09 · **Formats bumped**: `snag-report@2` (Platforms + Assignee lines; Last confirmed moved into Platforms),
  `snag-export@2` (per-platform fields), new `snag-tasks@1` (fix-in-cursor data). CSV gets three `Labels` columns
  (`snag-<slug>-<n>`, `ios`, `android`) plus `Platform` — Jira imports repeated Labels columns as several labels.
- 2026-12-04 · B09 · **Mine** on the canvas = assigned to me, or created by me when unassigned. The dashboard's "Mine" button just
  sets `assignee=<my name>` (a plain URL filter that also works in exports and Send to…).
- 2026-12-04 · B09 · **Only new or changed** = skip an issue when `last_sent_to = template` and no `issue_edited`, `issue_moved`,
  `status_changed` or `reply_added` event is newer than `last_sent_at`. Pasting Jira keys doesn't count as a change. Recording a send
  is a raw `update` that leaves `updated_at`/`version` alone (no false 409s in open threads) plus one `issues_sent` event.
- 2026-12-04 · B09 · **Send API is JSON** (`GET /api/p/[slug]/send` → `{text, numbers}`) instead of the planned `send.txt` with
  headers: the dialog needs the issue numbers to record the send and build "Copy link". The text is fetched when the template or
  scope changes, so Copy writes to the clipboard synchronously inside the click. **Copy link** = the data-only export URL
  (report/tasks templates → `export.md`, json → `export.json`) with `numbers=` when the scope is a selection or only-new is on
  (≤ 1000 numbers); templates are never behind a URL. Templates are read from `prompts/send/` at runtime
  (`outputFileTracingIncludes` ships them to Vercel).
- 2026-12-04 · B09 · Undo of **Remove from <platform>** re-adds the platform and restores its previous status (not just "open").
  The platform toggle is hidden on one-platform projects, and all copy stays as before there ("Reviewed", "Resolve",
  "Start re-check"), so existing one-platform e2e specs keep their wording; they import the sample as iOS only.

- 2026-12-07 · B10 · **Expected specs are computed in the browser** at creation (annotation under the pin / box centre,
  smallest box wins; build targets mapped through the shot's alignment, else the shared width within the 15 % aspect rule)
  and sent as `expectedSpecs`; the server validates the shape only. Picking an autocomplete element switches it; × clears it.
  Exports use the stored value and fall back to the old computed text line for older issues.
- 2026-12-07 · B10 · **Overlay alignment = `build_shots.overlay` jsonb** `{dx, dy, scale}` (design px, × fitted width), saved
  400 ms after the last nudge, last write wins, **no event** (no event type fits; it's a view setting). Other viewers pick it
  up through the ETag revision (now includes `overlay_updated_at`). Scale 0.25–4, offsets within ±2 frames. Drawn only in
  Overlay; side by side stays untransformed. Pins on the build follow the CSS transform.
- 2026-12-07 · B10 · **Colour match = CIEDE2000 ΔE ≤ 3.0** (`LIMITS.colorMatchDeltaE`, `src/lib/step/color.ts`, tested with
  the Sharma reference pairs). Pixels are read from an off-screen canvas of the same image with `crossOrigin="anonymous"`;
  every storage `<img>` and the next-screen prefetch now load in CORS mode so the browser cache entry is shared (a cached
  no-CORS copy would otherwise block the canvas). R2 CORS already allows GET from `*`.
- 2026-12-07 · B10 · **Neighbour** (Alt measure) = an annotated box (text or layer) lying entirely on that side of the hovered
  box (touching allowed) and overlapping it on the other axis; nearest wins; none → dashed line to the frame edge.
  Boxes that contain the hovered one (its own layer) are never neighbours.
- 2026-12-07 · B10 · **Formats bumped**: `snag-report@3` (Type line; Expected from the stored specs, `· ls N` included),
  `snag-export@3` (`type`, `expectedSpecs`), `snag-tasks@2` (Type line), CSV `Component` column after Priority.
  Suggestions (`snag-suggestions@1`) accept an optional `type` (additive, so no version bump).
- 2026-12-07 · B10 · The Specs overlay's hover tooltip is replaced by the Inspector (`textTooltip`/`colorLabel` removed;
  one formatter `specLine` in `shared/expected-specs.ts`). The colour picker works on read-only projects (archived) on
  desktop; it is hidden on small screens with the rest of the editing tools. Inspect is off on `(hover: none)` devices.
- 2026-12-07 · B10 · Thread keys use their own listener (`isEditableTarget` + `[data-thread]`), because `isTypingTarget`
  treats every open popover as typing. `↑`/`↓` follow the side-panel list order (falls back to every shown issue).

- 2026-12-07 · B10.1 · **Platform toggle root cause**: `history.replaceState(window.history.state, …)` kept Next's `__NA`
  marker, so Next skipped syncing `useSearchParams` and the stale `?platform=` won over the click. The shown platform is now
  React state (init `?platform=` → saved pref → first), the URL is written with `replaceState(null, …)`; same fix for `?issue=`.
- 2026-12-07 · B10.1 · **Align** worked in code but was undiscoverable (Overlay only, no key, 1 px nudges, no numbers). Now:
  toolbar button + `A` (turns Overlay on), floating Align panel (arrows, scale, X / Y / Scale fields, Fit to design width,
  Skip status bar, Reset, Done), Enter/Esc = Done. `align-controls.tsx` replaced by `align-panel.tsx`.
- 2026-12-07 · B10.1 · **Skip status bar** = `dy = designStatusBar − LIMITS.statusBar[platform] × scale` with iOS 54 / Android 32
  design px (`shared/constants.ts`); design status bar = a top layer named like "Status bar" (y ≤ 1, h < 120), else 0.
- 2026-12-07 · B10.1 · **Review order** pref (`both` default / `one`) in `snag:prefs:<slug>` (per browser, like the other step
  prefs). Pure `nextReviewStep()` in `src/lib/step/review-flow.ts`. Reviewed saves are queued so rapid pill clicks land in order.
- 2026-12-07 · B10.1 · **Fit screen** replaces Fit width as the default zoom (`fitScreenZoom`: first viewport — frame height
  capped at `device.viewportHeight` — fits the pane minus the toolbar's 96 px); "Fit width" stays in the menu. `StepProject`
  gained `viewportHeight`.
- 2026-12-07 · B10.1 · **First-visit tips** remembered in `localStorage["snag:tour"] = "done"`; Playwright's default
  `storageState` sets it so other specs aren't interrupted (the controls spec clears it to test the tour).
- 2026-12-07 · B10.1 · **Issue edits are queued per issue** and sent with the newest version the server returned: pressing
  `1` then `E` quickly used to send the second PATCH with a stale version → 409 "Someone else changed this" (found by the e2e
  run; `inspect.spec` now presses both back to back and fails without the fix).
- 2026-12-07 · B10.1 · **Local DB for tests**: `scripts/neon-local-http.ts` speaks Neon's HTTP protocol over `pg`;
  `NEON_LOCAL_HTTP_URL` points `neonConfig.fetchEndpoint` at it (ignored when `VERCEL` is set). `pg` is a dev dependency.
- 2026-12-07 · B10.1 · Stale B09/B10 e2e expectations fixed now that they ran for the first time (CSV Component column,
  "has no iOS build shot yet", toast-scoped Undo, waits for annotations/hydration). Pin-drag and dashboard-filter tests
  re-measure / re-pick after hydration and zoom re-fit.
- 2026-12-07 · B10.1 · Top-bar review pills show the state word ("reviewed" / "to review") from 1400 px; below that the
  filled ✓ vs dashed ○ plus tooltip carry it. The shown platform's pill is bold (a ring looked like keyboard focus).

- 2026-12-07 · B11 · **Match rules** are keywords (case-insensitive; spaces, `-`, `_`, `/` collapsed; word edges) or
  `/regex/`. Names checked: frame name (whole screen), each instance's own name and main component (set) name (box), layer
  names (box). Components inside a detected feature's box aren't "unmapped"; Figma auto names (`Frame 12`) are never listed;
  `_`/`.`-prefixed and < 32 × 32 px names sit behind "Show small components".
- 2026-12-07 · B11 · `components[].variant` added to the annotations (variant name when the main component is in a set);
  `components` is optional, package `version` stays 1. Seed (36 features) verified against the real file: all match, on
  98/98 screens; unsure entries carry `notes: "verify …"`.
- 2026-12-07 · B11 · **No feature events**: feature status / ticks / notes aren't in the events table; the project revision
  (ETag) covers `project_features` and `feature_occurrences`, so polling picks them up.
- 2026-12-07 · B11 · **Has issues** is set automatically (from Not checked or Works only) on create, accept (incl. bulk),
  linking a feature, reopen, "Also on" and restore — never on plain edits, so "Works anyway" sticks. It stays after fixes
  ("0 open — mark Works?"). Link holders may set status, tick states, edit notes/assignee and attach features; catalogue,
  Re-detect, Refresh design data, map/ignore are team only. Ignore is team-wide. A name may match several features.
- 2026-12-07 · B11 · **Detection runs on the server** at the end of the import (`finishImport`, failure is logged and
  Re-detect exists); the wizard's Features step runs the same `detectProject` in the browser only to show counts and
  unmapped names. Refresh design data stores new files at `projects/<id>/<kind>/<key>.r<ms>.<ext>` (never overwrites) and
  only accepts URLs under the project's own storage prefix.
- 2026-12-07 · B11 · Formats: `snag-report@4` + `snag-export@4` (issue `feature`, `features[]`), `snag-tasks@3` (Feature
  line), new `snag-features@1` (`features.md`, feature-checklist template). CSV gets a 4th `Labels` column
  (`feature-<key>`) and a `Feature` column after Platform. Report/tasks line: `Feature: GWP (feature) · label feature-gwp`.
- 2026-12-07 · B11 · Excel import uses **read-excel-file** (MIT, maintained, browser build, loaded only when a file is
  picked); CSV uses our own RFC 4180 parser (`shared/catalogue-import.ts`, `,` or `;` sniffed, BOM stripped).
- 2026-12-07 · B11 · Dashboard feature filter is a "Feature" select in the issue filters (Any / each feature / No feature),
  set by the Features card links; not a separate chip.
- 2026-12-07 · B11 · Optimistic feature updates start from the rendered data (`fallbackData` isn't in the SWR cache) — the
  e2e run caught status clicks that didn't show until the next poll.

- 2026-12-07 · B12 · **Duplicates** (user decision): a duplicate keeps its own per-platform statuses; it is left out of
  every number (counts incl. Suggested, map, re-check, feature open counts, project card, step badge), nests under its
  original in lists, shows in export.md / export.json / the Claude export, and is left out of export.csv and the handoff
  sends (create-jira, fix-in-cursor, dev-handoff). Rules: original exists, isn't deleted / suggested / a duplicate; an issue
  with duplicates can't become one. Marking is link level (like editing an issue). Formats: `snag-report@5`, `snag-export@5`.
- 2026-12-07 · B12 · **Who may paste what** (user decision): `new` rows / `snag-suggestions@1` = link holder (they arrive as
  suggested); any row that changes an existing issue (severity, type, assignee, duplicateOf, jiraKey, status) = team
  (cookie or `x-snag-passcode`). The preview marks those rows "Needs team" with an inline Unlock; Undo has the same rule.
- 2026-12-07 · B12 · **One "Paste from Claude" dialog** (user decision) replaces "Paste Claude suggestions"; "Paste Jira keys"
  (team) opens the same dialog. It detects `snag-changes@1`, `snag-suggestions@1` or Jira keys, and finds the block inside a
  whole pasted Claude answer (last JSON block with a `format`, else the last block of `#12 KEY` lines). Old endpoints stay.
- 2026-12-07 · B12 · **Events have no source column**: changes from Claude are ordinary events with `data.source = "claude"`,
  `data.batch`, `data.note`; one new event type `changes_applied` holds the batch summary (an undo logs another with
  `undoOf`). Field changes are one `db.batch` (update guarded by version + events); new suggestions are written after them
  (not in the same transaction — harmless, they are suggestions). Apply sends the preview's issue versions back: an issue
  edited since the preview → 409, nothing applied.
- 2026-12-07 · B12 · **Live link uses card URLs only**: item 2 asked for compare links, item 11 for "card URLs, not screen
  images" — went with item 11; `data.json` / `claude.json` drop `compareUrls`. Compare tiles stay reachable via `brief.md`.
- 2026-12-07 · B12 · **Own streaming ZIP writer** (`src/server/claude/zip-stream.ts`: deflate per text file, PNG stored,
  own CRC-32, pull-based stream) so the download starts at once and memory stays bounded; jszip only buffers. Cards render
  one ahead; a failed card becomes a small "couldn't render" PNG instead of breaking the ZIP.
- 2026-12-07 · B12 · Card region = box + 24 px (min 160 px) or 320 frame px around a pin (PACKAGE-FORMAT §5 updated);
  captions and pin numbers use the 5×7 pixel font (extended to A–Z, digits, punctuation; NFKD, unknown → `?`).
- 2026-12-08 · B12 · **Estimate constants**: tokens = ceil(chars/4) + 1,200 per image; bytes = text × 0.35 + 260 KB per
  card + 700 KB per screen file. On the sample: design-only cards ≈ 8 KB (flat test screens), cards with photo-like build
  shots ≈ 530 KB, screen files ≈ 1.3 MB — kept the middle values; re-measure on a real project if the hint is off.
- 2026-12-08 · B12 · Send templates gain `expects` (`send` / `zip` / `live`, list allowed) and say it in their first lines;
  new `claude-project-update` and `triage` (data kind `claude` = the live link's Markdown; Copy link = `claude.md`).
  `duplicates` now answers with a `snag-changes@1` block. README.md in the ZIP describes `snag-changes@1` inline (the ZIP
  goes to claude.ai without the repo).

- 2026-12-09 · B13 · **Severity confirmed** is a per-issue flag (user decision): `issues.severity_confirmed_at/_by`. Set when
  a person creates an issue, changes its severity, clicks **Confirm {sev}** in the thread or uses "Confirm severity (n)" on a
  dashboard selection (`POST …/issues/confirm-severity`); cleared/unset when Claude sets severity (accepted suggestions,
  `snag-changes@1`, write API without `severityConfirmed: true`). Undoing a Claude change batch doesn't restore an earlier
  confirmation. Migration 0008 (additive, backfills human issues).
- 2026-12-09 · B13 · **Features stage done** = detection ran and no unmapped components are left, or "Mark done"; Skip marks it
  skipped (user decision: integrations imported is not a condition; "Import integrations CSV" is only a helper link for the
  team). Features is optional, so it is **never the current stage**. `featureDetection.unmapped` is written by every detection
  run and whenever the unmapped list is computed; that refresh doesn't bump the project revision.
- 2026-12-09 · B13 · **Round ≥ 2 Screenshots** (user decision): required = screens with issues still open from earlier rounds,
  per platform, needing a shot uploaded in the current round; the other screens are an optional "Spot-check for regressions
  (optional): 12 / 80" counter (= a shot uploaded this round) that never blocks the stage.
- 2026-12-09 · B13 · **Skip / Mark done / Mark handed off: any link holder** (user decision), stored in `projects.journey`
  (handed off per round), logged as `journey_marked` events, Undo in the toast and on the stage. A handed-off mark covers the
  issues created before it **also in later rounds** (the latest mark of this or an earlier round counts), so round 2 doesn't
  ask to hand off round-1 issues again.
- 2026-12-09 · B13 · **Fixing** counts as done while a round ≥ 2 re-check is pending ("the round 2 build is here") or when only
  P3 is open. Triage and Fixing read "Comes after the review" before the first pass (nothing looked at yet ≠ nothing to do).
- 2026-12-09 · B13 · Progress chips in lists are computed from the issue row (no event queries): `Severity?`, `Sent` / Jira key,
  `Fixed iOS` (when partial), `Verified` (resolved in a later round than created, via `resolvedRound`). The thread's full
  timeline comes from events (`GET …/issues/[n]/timeline`); bulk sends and bulk Jira keys are matched by issue number.
- 2026-12-09 · B13 · The **next-step banner** is on the step view only, at the top of the side panel (a bar under the top bar
  shifted the canvas); hidden in re-check and below 900 px; dismissed per browser session per rule + round
  (`sessionStorage["snag:next:<slug>"]`). On the dashboard the Journey card's Next step row is the banner.
- 2026-12-09 · B13 · Step top bar at ≤ 1440 px: the journey label, the screen-status text and the category crumb show from 2xl
  only, so the screen name keeps its room (icon + sr-only text below). Guide illustrations are drawn with lucide icons, not
  screenshots. Activity paging uses the event timestamp as cursor (events sharing a timestamp at a page edge can be skipped);
  grouping joins the latest matching group within 10 minutes even with other lines in between.
- 2026-12-09 · B13 · Triage filter option text is "P1/P2 to confirm" (not "Severity not confirmed": it clashed with the
  Severity select's accessible name). `/docs/claude-project.md` serves `docs/CLAUDE-PROJECT.md` read-only for the guide.
- 2026-12-10 · B14 · **Demo project** (user decision): the hand-off walkthrough uses the real **sculpted-demo** project in
  production; the guide's Import step also links a team-only "Try it with the demo package" (`/import?demo=1`, the 44 KB
  e2e sample bundled at `public/demo/sample.snagpkg.zip`; the choose step also offers it under "Or use a package file").
- 2026-12-10 · B14 · **Visual facts backfill** (user decision): automatic (up to 25 missing per dashboard or hub request, in
  `after()`, skipped under Vitest) plus `npm run facts:backfill [-- --project <slug>]`. Facts are written without bumping
  `version` (no false 409s); they change `updated_at`, so open views refresh.
- 2026-12-10 · B14 · **Hub link: team only** (user decision): link holders can open the wizard and tick steps but see "Ask your
  team to enable the live hub"; `GET …/claude-hub` returns `url: null` for them. **Journey**: a chip on the journey card
  ("Set up Claude · n/5" → "Claude set up ✓" + stale hint); the 8 stages and Next step rules are unchanged.
- 2026-12-10 · B14 · Hub routing is one catch-all `src/app/c/[key]/[[...path]]/route.ts` (`/c/<key>` alone = index.md) with
  a page registry in `src/server/hub/pages.ts`; renderers are pure (`src/lib/hub/`). Every link is absolute; index.md lists
  ready-made filter URLs (Claude's fetch only opens URLs it has seen). Suggested/deleted issues are never in the hub
  (`issue/<n>` → 404); open duplicates are listed with "duplicate of SNAG-n" and not counted. Archived projects stay readable.
- 2026-12-10 · B14 · Hub headers: `x-robots-tag: noindex, nofollow`, `public, max-age=60` (no `s-maxage`, so turning the key
  off works at once on the server), weak ETag = hash(project revision, path, query, UTC date) → 304. 120 requests/min per key
  in `rate_limits` (one upsert per request, 2 % of requests trim windows older than 10 min); 429 + `Retry-After`. `lastUsedAt`
  is written at most every 5 min and does not change `updated_at` (so it doesn't move the ETag). Unknown, malformed or
  disabled keys → 404 with no detail. Enabling again keeps the key; **New link** (rotate) makes a new one at once.
- 2026-12-10 · B14 · Card image URLs in the hub stay the existing `/api/p/<slug>/issues/<n>/card.png` (cached 5 min), as in
  the ZIP and the live link: the hub therefore shows the project link (it already did in Snagboard links). Rotating the
  Claude key doesn't change the slug.
- 2026-12-10 · B14 · Formats: `snag-report@6`, `snag-export@6`, `snag-tasks@4` add the Measured line / `visualFacts`.
  `snag-claude-export@1` keeps its version (additive): `scope.mode` gains `hub`, `scope.layout` (`folders`|`flat`) is new and
  issues carry `visualFacts`. Project baseline = `preset=baseline` on `claude.zip` / `claude/estimate` (status open, Full,
  cards, no screens, `layout=flat`); the estimate returns the flat `files` list; downloading records `claude_hubs.baseline`
  and the ZIP is named `snagboard-<name>-baseline-<date>.zip`. `layout=flat` also works as a plain option.
- 2026-12-10 · B14 · Stale baseline = issues numbered after the baseline's newest number that are not suggested, deleted or
  duplicates, or the round moved on. Hub issues.md / activity.md pages are greedy chunks of ≤ 32,000 characters; activity
  lists up to 3,000 events per window (then "older events are left out").
- 2026-12-10 · B14 · Catalogue notes on `guide/catalogue` pass through `redactSecrets()` (key/token/password `name: value`
  pairs, `sk_…`-style keys, Bearer tokens, long random strings → `[redacted]`).
- 2026-12-10 · B14 · Copy card for Claude writes `image/png` with `ClipboardItem` inside the click; where the browser
  refuses, it downloads `SNAG-n.png` with a toast (headless e2e accepts either).
- 2026-12-10 · B14 · Getting started guide done marks live in `localStorage["snag:guide"]` (read with
  `useSyncExternalStore`); the URL follows the step with `history.replaceState`. The guide text for USE-04 is checked
  against the prompt file by a unit test.
- 2026-12-10 · B15.1 · **robots.txt**: `Claude-User`/`ChatGPT-User`/`Perplexity-User` get `Allow: /c/` + `Disallow: /`; `*` stays `Disallow: /` (`src/lib/hub/robots.ts`, also the evaluator). There is no middleware in the repo and `vercel.json` has no firewall rules; Firewall / Attack Challenge Mode are dashboard settings, so they can only be detected (Test hub), not changed from code. **Test hub** now runs on the server (`POST /api/p/<slug>/claude-hub/test`, team only) as a non-browser `Claude-User` agent and reports robots.txt blocks, Vercel challenges, Deployment Protection, off hub, non-Markdown answers.
- 2026-12-10 · B15.2 · **Duplicate project is two stages, not one request.** Rows are copied in one atomic `db.batch` into a new project that
  stays `importing` (so the existing "still importing" gates hide it), then `POST /api/projects/<newId>/copy` copies files for ~20 s per call
  and stores `projects.copiedFrom.progress` (new jsonb column, migration 0010, plus event type `project_copied`). Resume = call it again.
  While copying, `packageId` is `copy:<id>` (the partial unique index on importing packages would otherwise block a copy next to an unfinished
  import of the same package); the real id is restored when the last file is copied. Storage got `copy(from, to)` (R2 `CopyObject`; a missing
  source is skipped and counted).
- 2026-12-10 · B15.2 · **Options:** the brief's three toggles are Issues & replies, Build shots, "Reviews, rounds and features". Issues force
  Build shots on (build-side issues sit on a shot; also enforced by the API with 422). With rounds off everything is clamped to round 1. The copy
  gets a fresh Claude hub row (new key, disabled); setup ticks/baseline are not copied. Soft-deleted rows are copied too. The source is read
  without a snapshot (rows are read one table at a time), so a write in the same few hundred ms may be missed. Not copied: `lastClaudeExportAt`.

- 2026-12-10 · B15 · **Note-only matches** (user decision): a feature found only in a screen's design notes (labels, notes,
  Dev Mode annotations, component descriptions — never comments) gets one whole-screen auto occurrence with
  `feature_occurrences.matched_via` and the note's first 120 chars as `matchedName`; a name match on that screen wins.
- 2026-12-10 · B15 · **Dashboard rows** (user decision): screen thumb + CSS pin dot; click opens the issue's `card.png` in the
  Lightbox with **Card · Screens**. The thread's **View card** shows the card only (the screen is already on the canvas).
- 2026-12-10 · B15 · **States from the design** (user decision): "From the design: + X" chips; the team adds one with the new
  catalogue action `PATCH /api/catalogue/<id> { addState }` (idempotent, case-insensitive, bumps `version`).
- 2026-12-10 · B15 · `designContext` lives **inside `annotations/<key>.json`** (package version stays 1; Refresh design data
  already swaps annotations). The DB keeps a copy in `screens.design_context` (migration `0011_design_context`, additive and idempotent: `ADD COLUMN IF NOT EXISTS`, because an earlier preview of PR #19 had applied the same columns as `0010_design_context` to the shared preview database)
  for detection, map counts, exports, hub and send; the Notes tab reads the annotations it already loads.
- 2026-12-10 · B15 · Formats: `snag-report@7` (Design notes on a screen's first issue, later issues "see SNAG-n"),
  `snag-tasks@5` (compact notes on every task). `snag-claude-export@1` and `snag-hub@1` stay (additive `designContext`);
  `snag-export@6` and the CSV are unchanged.
- 2026-12-10 · B15 · Lightbox zoom is relative to the **first pane's** width (side-by-side panes share one zoom, scroll in sync).
  Images without known size (issue cards) load at natural size. Wizard images come from the zip as object URLs, revoked on
  close; the wizard's hover preview uses the thumbnail.
- 2026-12-10 · B15 · **Category notes** (user decision, after the real-file check): a note between a category heading and that
  category's first row of screens applies to every included screen in the category (source `category_note`, matched like
  notes). Column = min(heading x, leftmost screen) … rightmost screen edge; the largest horizontal overlap wins; a section
  category without a heading TEXT uses the section's top. Real file: 9 notes → all 98 screens.
- 2026-12-10 · B15 · **Shared component notes** (user decision): a component description identical on 2+ screens of a project is
  shown once (S1, S2 … in screen order) in a project-level section and only referenced per screen — Notes tab ("See all shared
  notes" dialog via `GET /api/p/<slug>/design-notes`), issues.md / report@7 / tasks@5 ("## Shared component notes" after the
  header), data.json (`sharedComponentNotes`, screens' `sharedNotes`, own `designContext`), hub (new `notes.md`). The package
  keeps every screen's notes complete; the dedupe is per project in the app. Map mark and Notes badge count **own notes only**
  (SQL `ownNotesCount`). Real file: one shared note (S1 Product Grid Cell / SuperGrid, 43 screens).
- 2026-12-10 · B15 · The real Sculpted package is **not published**; the user re-makes it once after B16 (precise element targeting).
- 2026-12-10 · B16 · **Tree in annotations**: optional `tree` key in `annotations/<key>.json` (package `version` stays 1), compact
  keys (`id p n t k b vb c vp s`), pre-order, path not stored (the app derives it). Older packages still import; the step
  view (per screen) and dashboard (`featureDetection.screensWithTree < screens`, or no detection) show the banner.
- 2026-12-10 · B16 · **Kinds**: vector-only icons up to **96×96** (the prompt said 48; real icons are often 64–96 px frames),
  name-matched icons (`icon|ic|glyph|chevron|arrow|close|logo`) up to 64; ELLIPSE / LINE / RECTANGLE count as **shape** (not
  icon) unless they carry an image fill. Picking: icon › text › nearest meaningful ancestor (image, instance/component,
  named container); a later opaque node hides earlier ones outside its subtree.
- 2026-12-10 · B16 · **Element** (`issues.element` jsonb, migration 0012) is a snapshot with readable keys; the **server
  derives `expectedSpecs`** from it (text spec, else a layer box), so Expected, Measured and old outputs keep working.
  A retarget (PATCH `element`) logs `issue_edited` with the old/new path. `featureDetection.screensWithTree` drives the
  dashboard banner. Typing another name keeps the node; × in the draft makes it `custom` (name only).
- 2026-12-10 · B16 · **Unaligned build shots** (user decision): shared-width guess, element `approx: true`, amber chip
  "Approximate — Align the screenshot for precise targeting"; a shot that can't be mapped (shape differs > 15 %, no
  alignment) gets no element and a "Align the screenshot…" note. Picker mode on a build shot keeps comparing with texts.
- 2026-12-10 · B16 · **Figma link** (user decision): node link (`node-id` with `:`→`-`, URL-encoded, e.g.
  `I101-596%3B101-3980`) plus a small "frame" link as the fallback. The API resolves the real nested id; opening it in
  Figma is the hand-off check.
- 2026-12-10 · B16 · Unchanged on purpose: the status bar / home indicator / keyboard subtrees stay skipped (user
  decision); Alt measure keeps today's neighbour set (texts + named layers); breadcrumb retargets to ancestors only
  (Cmd/Ctrl+click and `]` go deeper).
- 2026-12-10 · B16 · Formats: `snag-report@8`, `snag-tasks@6` (Element / Element spec (from Figma) / Parent (from Figma)
  lines), `snag-export@7` (issue `element` + `links.figmaNode`); CSV description gets the plain lines. `snag-claude-export@1`
  and `snag-hub@1` change additively. Visual facts' expected colour prefers the element's colour (text colour or icon fill).
- 2026-12-10 · B16 · The session's `DATABASE_URL` is malformed (no user/host parse), so DB unit tests and e2e ran on the
  local Postgres (`scripts/local-db.sh`). Migration 0012 (`ADD COLUMN IF NOT EXISTS element`) runs on deploy as before.
- 2026-12-10 · B17 · **Spec lines (user decision: keep both)**: B16's `Element spec (from Figma)` line stays in report / hub / ZIP /
  CSV / export; the attached Expected is its own line, `Expected (from Figma)` or `Expected (unconfirmed)` for auto data. Fix in
  Cursor tasks show attached Expected only (no Element-spec line). The old computed Expected fallback (annotation under the pin) is
  gone: no attachment = no Expected line. Formats `snag-report@9`, `snag-export@8` (issue `expectedConfirmed`, `autoData`;
  top-level `hiddenScreens[]`), `snag-tasks@7`.
- 2026-12-10 · B17 · **Hub and ZIP tasks are data only (user decision)**: hub `tasks.md` / `task/<n>.md` and the ZIP's new `tasks.md`
  carry the task sections without "Steps for you"; the steps live in `prompts/send/fix-in-cursor.md` and `snagboard.mdc` only. The
  hub issue-page link in a task is added only for team requests while the hub is on (B14 rule); hub pages always link to themselves.
- 2026-12-10 · B17 · **Duplicate screen, build issues (user decision: copy the shot over)**: a moved build issue goes onto the
  original's current shot on that platform; if the original has none there, the duplicate's shot row is copied onto it (same file
  URL, `build_shot_added` with `copiedFrom`). Undo (toast) moves back only issues unchanged since the move and soft-deletes
  copied shots no live issue uses; a plain Unhide keeps moved issues where they are.
- 2026-12-10 · B17 · **Auto data backfill** (migration 0013): every Expected that existed before B17 is `autoData.expected`; a feature
  link is `autoData.feature` unless an `issue_edited` event set it to its current value. Nothing is deleted; ✓ keeps, ✕ removes,
  each logged as `issue_edited`. Element, description, severity and type are unchanged.
- 2026-12-10 · B17 · **Element name**: `elementName` stays required in storage; the server fills it from the chip or, with no element,
  the description's first words (≤ 60 chars, cut at a word). The draft falls back to the annotated text / layer under the click whenever
  no tree node is targeted (not only for old packages).
- 2026-12-10 · B17 · **Hidden screens** use one SQL condition (`visibleScreen()`: not deleted, `duplicateOf` null) in steps, stats,
  journey, features, projects, visual facts and issue lists; `requireScreen` / `findIssue` and `listIssues` with `screen=` still reach
  a hidden screen (banner view, its thread). A screen that has hidden duplicates can't be hidden itself (no chains).
- 2026-12-10 · B17 · **Duplicate suggestions** rank same display / Figma name (normalised, copy markers dropped), then same category,
  then a similar image (dHash ≤ 6 of 64 bits). `screens.imageHash` is only filled for projects imported or design-refreshed after
  B17; older ones get name / category suggestions only.
- 2026-12-10 · B17 · Fix in Cursor leaves the screen's design notes out of the task (the prompt's section list has no place for them);
  Measured still uses B16's element colour as the expected colour. Download ZIP takes at most 50 issues (Copy task works for any
  number); the issue card PNG is the task's image.
- 2026-12-10 · B17 · As in B16, DB unit tests and e2e ran on the local Postgres (`scripts/local-db.sh`); migration 0013 is additive
  (`IF NOT EXISTS`, `ADD VALUE IF NOT EXISTS`) and runs on deploy.
- 2026-12-11 · B18 · **Keep sticky bars, Off** (user decision) = no band detection: the parts are joined by overlap only (the escape
  hatch when detection grabbed real content or a screen has no fixed bars). The preview keeps both seam sets (bars cut / as-is), so the
  toggle never loses manual seam changes; the saved `stitch` holds the active set.
- 2026-12-11 · B18 · **Fit on long screens** (user decision): the default Fit (key `0`) fits the width on a screen taller than 1.5× the
  viewport (`isLongScreen`), Fit screen otherwise; a picked zoom still sticks. Sync scroll is unchanged (relative position) and works with
  stitched shots. Two follow-ups found by the e2e run: long-screen Fit is **capped at 100 %** (Overlay's full-width pane gave 203 %), and
  the canvas now remembers the scroll position as a fraction and restores it when panes remount (Overlay ↔ side by side, narrow switch,
  first build shot) or a fit zoom changes with the pane size; before, the build pane came back at the top after Overlay. History is
  revalidated after a build shot is saved (SWR's 2 s dedupe could show the old list).
- 2026-12-11 · B18 · **Order**: files of one drop / choice are sorted by name (natural order, `IMG_9` before `IMG_10`), then appended in
  arrival order (paste one after another). A batch that would take the tray over 6 is refused whole ("Stitch up to 6 screenshots").
  1 file without an open tray = a normal upload, as before.
- 2026-12-11 · B18 · **Analysis**: every part is drawn at the stitched width and reduced to 96 grayscale columns at full row resolution
  (columns averaged in JS — Chrome's canvas downscale blends neighbouring rows and moved band edges by 2 px). Bands = rows matching in every
  part (≤ 10 % pixels > 24 levels apart, the rest ≤ 5 levels; ≤ 4 odd rows inside a band, ≥ 75 % matching, ≤ 25 % of a part). Overlap =
  coarse search (~300 rows) inside the bottom 60 % of the upper part's content, refined on full rows; confidence = clear winner × absolute
  match × vertical texture; mean diff > 12 → 0 px / confidence 0 ("No overlap found"). Runs in a module Worker (Turbopack bundles
  `new Worker(new URL(…))`), main-thread fallback.
- 2026-12-11 · B18 · **Storage**: parts keep their original files at `…/build/<key>-<platform>-<ts>-p<n>.<ext>` (same `<ts>` as the stitched
  image; the upload route's build-shot rules apply). The server checks parts are under the project's `build/` prefix (not the screen's key:
  a shot copied from a duplicate screen re-stitches with its original part files), the width, and that `stitchLayout` gives the image's
  height (±1) ≤ 20 000. Duplicate project copies and remaps part files; Mark screen as duplicate copies `stitch` with a copied shot.
- 2026-12-11 · B18 · **Re-stitch = a new build shot** (like Replace): pins on the old stitched shot stay on it ("On an older build shot");
  editing in place would move normalised pins. Re-stitch reuses the stored parts (no upload).
- 2026-12-11 · B18 · **Encoding**: PNG, else WebP 0.92 (when the browser really encodes WebP), else JPEG 0.9 — the first ≤ 15 MB; a canvas the
  browser can't allocate gives "Your browser can't build an image this tall — use fewer screenshots or Chrome". Exports, cards, crops and
  visual facts are unchanged (no format bump); the stitched shot is an ordinary build shot to them. Migration 0014 adds `build_shots.stitch`
  (additive, runs on deploy). DB unit tests and e2e ran on the local Postgres (`scripts/local-db.sh`), as in B16/B17.
## Log
<!-- Claude adds one line per finished prompt: date · prompt · commit · note -->
- 2026-12-03 · B01 · PR #1 · Vercel preview green after env + framework fixes · Foundation: Next 16.5 app, Drizzle schema + first migration (applied to the dev
  branch), Blob health, team unlock/lock, name gate, shared schemas, 28 unit + 4 e2e tests green.
- 2026-12-03 · B02 · PR #2 · Packager CLI: scan/build/sample, real example package (98 screens, 4 pairs, 8.9 MB, ~2 min 40 s)
  published to the inbox as `pkg_pnbryhfvew`; 48 new unit tests (76 total) green; sample fixture in `e2e/fixtures/`.
- 2026-12-03 · B03 · PR #3 · Import wizard (inbox + file, Web Worker validation, phone/full + duplicate choices,
  screens step), direct-to-Blob uploads with resume, project cards with rename/archive/delete; real package (87 of 98 screens
  after Full only) uploads in ~40 s locally incl. a tab close mid-import; 23 new unit (99 total) + 2 new e2e (6 total) green.
- 2026-12-03 · B04 · PR #4 · Step view: server-rendered steps with client navigation, side-by-side/overlay canvas (zoom, pan,
  sync scroll), build shots (file/drop/paste, history, aspect warning), specs legend/overlay, resume; 28 new unit
  (127 total) + 6 new e2e (12 total) green. 4000-px screen checked: sync scroll keeps both panes at the same fraction,
  overlay of a same-ratio shot lines up.
- 2026-12-03 · B05 · PR #5 · Issues: pins/boxes on design and build (click / drag > 8 px), draft popover with annotation
  autocomplete, move/resize with Undo, threads with replies, Resolve / Won't fix / Reopen, Accept / Reject, soft delete with
  Undo, `?issue=` links, 409 conflict handling; 24 new unit (151 total, incl. 7 against the DB: 10 concurrent creates → #1–#10)
  + 10 new e2e (22 total) green.
- 2026-12-03 · B06 · PR #6 · Map modal (thumbnail cards, search, filters, sizes), dashboard (locked state, tiles, round card, breakdowns,
  URL-filtered issue list), first-pass dialog, rounds + re-check mode; 23 new unit (174 total) + 7 new e2e (29 total) green.
- 2026-12-04 · B07 · PR (see hand-off) · Outputs: export.md / .csv / .json, brief.md, crop.png, compare.png, Paste Claude suggestions (dialog + `POST …/suggestions`),
  suggested list with bulk accept, Paste Jira keys + `jiraKey` PATCH, Outputs card with filters + copy link, `docs/API.md`; 54 new unit (228 total, incl. 7 against the DB)
  + 9 new e2e green.
- 2026-12-04 · B08 · PR (see hand-off) · Hardening: archived = read-only (409), delete screen + Undo, bulk reject + Undo, JSON body limits (413),
  race-free unlock rate limit, ETag/304 polling + revision-gated dashboard refresh, deleted screens hidden from stats/exports/Jira keys,
  keyboard/focus fixes (thread focus, discard prompt, radio-group filters), empty/error copy, polish; README "Use it" + Troubleshooting;
  15 new unit (243 total, incl. 21 against the DB) + 9 new e2e (47 total, incl. the full journey) green. **Build complete.**
- 2026-12-04 · B0R · PR (see hand-off) · Storage moved to Cloudflare R2 behind `src/server/storage` (r2 + local drivers), presigned
  browser PUTs via `POST /api/uploads`, inbox in the DB (`inbox_packages`, `POST /api/inbox`), packager publishes through the app with
  the passcode, `@vercel/blob` + `BLOB_READ_WRITE_TOKEN` removed; 21 new unit (264 total) + 47 e2e green on the local driver.
  Live R2 check blocked: the session's R2 token gets AccessDenied on the bucket.
- 2026-12-04 · B0R (cont.) · PR (see hand-off) · AccessDenied cause = EU jurisdiction bucket → `R2_JURISDICTION`; `storage:smoke` green against the real
  bucket; 2 new unit (266 total) green. Still `[~]`: Vercel preview build fails (env, not code — same build passes locally with `VERCEL=1`).
- 2026-12-04 · B0R · PR #9 + docs PR · Production (merge `8d3df8a`): `/api/health` → `{"ok":true,"db":true,"storage":true}`; real round trip
  via production: presigned PUT 200 → public GET 200 (bytes match) → `POST /api/inbox` 201 (production HEAD) → `DELETE /api/inbox/:id` 200
  (production delete) → object gone, inbox empty. **B0R done.**
- 2026-12-04 · UX · **Import step 1 shows the pairs** (grid + preview modal, live Kept/Left out, counts, identical copies row); step 2 uses the same Kept/Left out styling. SPEC §10 step 3 wording otherwise unchanged.
- 2026-12-04 · B09 · PR (see hand-off) · Platforms + Send to…: SPEC §1–§9.1, migration `0004_platforms` (additive, backfill → iOS),
  per-platform build shots / Reviewed / issue status / re-check / map / stats / exports (`snag-report@2`, `snag-export@2`, CSV
  labels), assignee + Mine, platform toggle (`P`, remembered, `?platform=`), Send to… dialog (6 templates in `prompts/send/`,
  Copy / Copy link / Download, only-new tracking, `snag-tasks@1`), issue-list selection; docs (API, PACKAGE-FORMAT, README, USE-02/03).
  276 unit green (incl. new platforms / send / per-platform stats tests); lint + typecheck green. **Not run**: migration, 23 DB
  unit tests (5 files, incl. new `send-db`) and e2e (incl. new `platforms.spec`) — the session's `DATABASE_URL` is rejected
  ("password authentication failed for user 'neondb_owner'").
- 2026-12-07 · B10 · PR (see hand-off) · Inspect & polish: SPEC §1–§11, migration `0005_inspect` (additive: `issue_type` enum,
  `issues.type/expected_specs`, `build_shots.overlay/overlay_updated_at`), hover Inspector + Alt measure, colour picker (`I`,
  ΔE00, copy toast with manual fallback), overlay Align (arrows / Shift / +− / drag / handle, Reset, saved per shot), Expected
  + type chips in the draft and thread, thread keys 1/2/3/E/↑↓, grouped `?` sheet, dashboard By type + filter, exports @3 /
  tasks @2 / CSV Component, docs (API, PACKAGE-FORMAT, send templates, USE-03). 307 unit green (new: measure, ΔE, overlay,
  schemas, byType, filters); lint + typecheck green. **Not run**: migrations 0004 + 0005, DB unit tests (5 files, incl. new
  type/overlay cases) and e2e (incl. new `inspect.spec`) — `DATABASE_URL` still rejected ("password authentication failed
  for user 'neondb_owner'").
- 2026-12-07 · B10.1 · PR (see hand-off) · Step view fixes + UX pass: platform toggle (state + `replaceState(null)`), Align
  mode (`A`, panel, fields, Fit to design width, Skip status bar), two-platform review (pills, Mark reviewed & next → other
  platform / next screen, Review order), grouped toolbar with "Name · key" tooltips, mode chip, Tools & shortcuts popover
  (`?`, ⋯ → Help), 4-step first-visit tips, Fit screen zoom, per-issue edit queue; SPEC §6.1/§11, README local DB. New
  `e2e/controls.spec.ts` (23 tests, one per control) + `e2e/ux-review.spec.ts` (screenshots in `docs/ux-review/`). 343 unit
  (incl. DB tests) + full e2e green on local Postgres; lint + typecheck green. Then, with the user's OK, against production
  Neon: 343 unit (DB tests ran) and all e2e green after two test-timing fixes (wait for the create POST before exporting;
  20 s polls); no test projects left behind. The session's own `DATABASE_URL` points at an old endpoint — update it.
- 2026-12-07 · B11 · PR (see hand-off) · Features, integrations & states checklist: team-wide feature catalogue (seed of 36,
  `/catalogue` list/search/edit/add/deactivate, Excel/CSV import with column mapping + preview, JSON export, ignored names),
  packager `components[]`, detection on import / Re-detect / Refresh design data (`feature_occurrences`), wizard Features step
  (Map / Create / Ignore), `/p/[slug]/features` (grouped checklist, status pills per platform, states, notes, assignee,
  filters, add / attach), step chips + drawer + `F` outlines + `?feature=`, issues auto-linked to the smallest feature box
  (picker in draft and thread), dashboard Features card + feature filter, exports (report@4, export@4, tasks@3, CSV,
  features.md), Send `feature-checklist` + dev-handoff "Group by feature". Migration 0006 (additive). Unit + DB tests and the
  full e2e suite (new `features.spec`) on local Postgres; lint + typecheck green.
  Vercel preview builds failed on the first B11 commits (log not visible from the session) and went green on a later
  docs-only commit with no code change — treated as a Vercel-side hiccup. Merged with the user's OK.
- 2026-12-08 · B12 · PR (see hand-off) · Export for Claude + write-back: SPEC §1/§2/§4/§5/§6/§8/§9/§9.1/§9.2, PACKAGE-FORMAT
  §2 (@5), §5 (`snag-claude-export@1` ZIP, cards, estimate, live link), §6 (`snag-changes@1`); migration 0007 (additive:
  `issues.duplicate_of` + index, `projects.last_claude_export_at`, event `changes_applied`). Duplicates (thread control, nested
  lists, left out of every count), stats extensions (platform × severity, assignee, feature, per round, top 10, feature
  coverage), Export for Claude dialog (presets, scope, modes, estimate, warnings) from the dashboard header / issue list /
  Outputs / step ⋯, streamed `claude.zip`, `claude/estimate`, live `claude.md` + `claude.json` (60 s), `card.png`, Paste from
  Claude (`changes`, `changes/undo`, preview + Needs team + Undo), send templates `triage` + `claude-project-update` +
  `expects`, `docs/CLAUDE-PROJECT.md`, API/README/USE-02/USE-03. 452 unit (incl. new claude-export, cards, changes,
  duplicates, zip-stream, claude-db) and the full e2e suite (new `claude.spec`) on local Postgres; lint + typecheck green.
- 2026-12-09 · B13 · PR (see hand-off) · Project journey & guidance UX: SPEC §1/§2/§4/§6.1/§6.2/§7/§8/§8.4/§8.5/§11, API.md;
  migration 0008 (additive: severity confirmed, `projects.journey`, event `journey_marked`). Derived 8-stage journey + Next step
  rules (`src/lib/journey/`, table-tested), Journey card on the dashboard, compact chip in every top bar, side-panel banner,
  "How Snagboard works" guide (? / journey / tour), severity confirm (thread + bulk), progress chips + thread timeline, faded
  duplicates + pin legend, per-platform screen status on map cards + status/screenshot filters, Recent activity (grouped, Show
  all), one empty-state pattern, 5-step tour. Audit shots in `docs/ux-review/b13-before/` and `b13-after/` (with notes). 535
  unit (incl. new journey, next-step, screen-status, timeline, progress-chips, activity, journey-db) and the full e2e suite (99,
  new `project-journey.spec` walking every stage) on local Postgres; lint + typecheck green.
- 2026-12-10 · B14 · PR (see hand-off) · Getting started guide, Set up Claude project, live hub, visual facts: SPEC
  §1/§2/§4/§6/§8/§8.6/§8.7/§9.2/§9.3/§9.4, API.md, PACKAGE-FORMAT §2/§5/§7, CLAUDE-PROJECT.md rewritten, new USE-04;
  migration 0009 (additive: `claude_hubs`, `rate_limits`, `issues.visual_facts`). 7-step guide on `/` (visitors + team),
  wizard (Outputs, step ⋯, `?setup=claude`, journey chip), hub `/c/<key>/…` (13 pages, md + json), baseline preset, server
  visual facts (sharp) + Measured + Copy card, demo package import. 573 unit (new guide, hub, hub-db, visual-facts) and the
  full e2e suite (new `claude-hub.spec`) on local Postgres; lint + typecheck green.
- 2026-12-10 · B15.1 · PR (see hand-off) · Hub fetchable by Claude: SPEC §9.3, API.md, CLAUDE-PROJECT.md troubleshooting + wizard note; dialog grid fixed (`minmax(0,1fr)`, footer stays a row); 11 new unit (robots rules/evaluator, Test hub) + e2e at 1280 px (fails without the fix); lint + typecheck + 598 unit + claude-hub e2e green on local Postgres.
- 2026-12-10 · B15 · PR #19 · Design notes packager → package → app (Notes tab, map mark, via-note matching, From the
  design states) → Claude outputs; one Lightbox + hover preview + S/M/L on every thumbnail surface. Follow-up: category notes
  and shared component notes. 617 unit green; e2e 106 passed + 4 opt-in skipped, project-journey failed once in the full
  run (sign-off stage read before it updated) and passed on its own rerun.
- 2026-12-10 · B15.2 · PR (see hand-off) · Duplicate project: SPEC §2/§4/§10.1, API.md; card ⋯ + dashboard ⋯ dialog with progress/resume, "Copy of …" marker;
  5 DB + 3 schema + 2 storage unit tests (counts, numbers, images, delete-original-keeps-copy, resume, options); lint + typecheck green.
- 2026-12-10 · B16 · PR (see hand-off) · Precise element targeting: Figma element tree per screen (packager `tree`, 8,762 nodes / 1.6 MB on
  the Sculpted file), hover/levels (Cmd/Ctrl+click, Alt+click, `[` `]`), box snap + alternatives, build clicks through the alignment (or
  "approximate"), `issues.element` (migration 0012) with breadcrumb retarget, thread facts + Open in Figma (node + frame), old-package banner;
  outputs `snag-report@8`, `snag-tasks@6`, `snag-export@7`, Claude/hub/Send carry path, node id, link, spec "from Figma". 671 unit + e2e
  118 passed (4 opt-in skipped, new `targeting.spec`) on local Postgres; lint + typecheck green.
- 2026-12-10 · B17 · PR (see hand-off) · Simpler comment form (one "Describe the issue" field, element chip with breadcrumb / Custom… / ✕,
  per-kind "+ Expected" and "+ feature?" chips, detected type, ⌘↵), Expected and feature only when clicked; auto data from before B17
  flagged "auto — please confirm" (migration 0013 backfill, ✓/✕, Triage filter + dashboard count, "Expected (unconfirmed)" in outputs);
  Fix in Cursor `snag-tasks@7` (dialog: Copy task · Copy image · Download .md+.png / ZIP; thread, selection, screen menu, Features row),
  `snagboard.mdc` Cursor rules page, hub `tasks.md` + `task/<n>.md`, ZIP `tasks.md`; Mark screen as duplicate (Shift+D, ⋯, screen
  menu, map card; moves issues with shot copy; Undo; map "+n duplicate hidden", dashboard card, banner; hidden from counts,
  navigation, journey, exports with a "Hidden duplicate screens" list). 727 unit + e2e 129 passed (4 opt-in skipped; new
  comment-form, cursor, duplicate-screen specs; dashboard clicks now wait for hydration) on local Postgres; lint + typecheck green.
- 2026-12-11 · B18 · PR #25 · Stitch 2–6 overlapping screenshots into one long build shot: tray (drop / choose / paste, reorder, remove),
  in-browser analysis (worker; fixed bars + row-matched overlaps with confidence), preview dialog (seam handles, ↑/↓, Keep sticky bars,
  low-confidence seams amber), parts + seams saved in `build_shots.stitch` (migration 0014), History "Stitched from N screenshots" +
  Re-stitch, Duplicate project copies parts; Fit = fit width (≤ 100 %) on long screens, scroll kept across Overlay. 749 unit (incl. DB)
  + e2e 133 passed (4 opt-in skipped; new stitch spec; zoom, targeting specs adapted) on local Postgres; lint + typecheck green.
- 2026-12-11 · B18.1 · Bug fix (no spec change): `POST /api/p/[slug]/design-data` (Refresh design data) threw
  `Invalid storage key: projects/<id>/` because it passed the folder prefix to `storage.publicUrl()`, which only takes keys.
  It now checks uploaded URLs with `isProjectFileUrl` (`src/server/storage/project-files.ts`, `keyFromUrl` + prefix, as
  `duplicate.ts` does); unit test `tests/unit/project-files.test.ts`. DB suites not run here (cloud `DATABASE_URL` is stale).
- 2026-12-11 · B18.2 · Bug fix (SPEC §6.1 wording only): stitching said "One of the files isn't an image we can read." although the tray
  thumbnails showed. **Cause, as far as it could be shown here:** that message came from a bare `catch {}` around
  `createImageBitmap(file)` in `decodePart()` — the browser's own error was discarded and no file was named — and the same
  single call guarded the one-file upload. **Not reproduced:** the new fixtures (1290 × 2796 Display P3 PNG 8-bit and 16-bit, plain
  PNG, JPEG, WebP, with and without a P3 profile) decode and stitch on the *old* code in Playwright Chromium and WebKit
  (Linux, headless), so the failing combination on the reporter's browser is still unknown. What is fixed regardless:
  (1) errors name the file and place ("Screenshot 3 (IMG_0003.png) couldn't be read: …") and the browser's error per decoder
  (`DOMException` name + message, file type, size, PNG bit depth / profile) goes to `console.error("[stitch] decode failed", …)` — if it
  still happens, that console line is the real cause; (2) decoding falls back from `createImageBitmap` to an `<img>` (the pipeline
  the thumbnail uses) and always draws onto an sRGB canvas; (3) files are accepted by content (magic bytes), so an empty or wrong
  `type` no longer blocks a PNG; (4) parts decode one at a time (and again at render), instead of all held at once.
- 2026-12-11 · B18.2 · **HEIC = a clear refusal, no decoder** (my recommendation, taken since the request allowed either): HEIC/HEIF is
  detected by its `ftyp` brand and refused by name ("IMG_4321.HEIC: HEIC isn't supported — export as PNG or JPEG."), in the tray and the
  one-file upload. A decoder would also have to transcode to PNG before storing (stored parts must be PNG/JPG/WebP) and adds a large
  lazy chunk; the iOS Simulator emits PNG. The e2e HEIC file is generated bytes with an `ftyp heic` header, not a real photo.
- 2026-12-11 · B18.2 · **Off the main thread:** decode + grayscale copies, the analysis and the final render run in one module worker
  (`stitch.worker.ts`: `OffscreenCanvas`, `createImageBitmap`, `convertToBlob`) with the same code as the main-thread path
  (`engine.ts`). No Worker, no OffscreenCanvas, a worker that fails or answers `unsupported`, or no answer in 90 s / 120 s → the main
  thread does that step and logs `[stitch] worker unavailable …` once. Tested both ways (Worker removed; Worker constructor throws).
  Saved parts (re-stitch) are fetched with `cache: "no-cache"` so a copy cached by a plain `<img>` (no CORS headers) is not reused.
  R2 CORS needed no change (`docs/r2-cors.json` already allows GET from `*`); `npm run storage:smoke` now prints a `CORS GET` line.
- 2026-12-11 · B18.2 · Colour: screenshots are drawn onto an sRGB canvas, so a Display P3 screenshot is converted to sRGB (saturated
  colours are clipped slightly) and the stitched image is sRGB; the parts are stored as the original files. Playwright's headless
  browsers don't colour-manage P3, so the e2e checks decode + overlap, not colour values.
- 2026-12-11 · B18.2 · e2e: new `e2e/stitch-formats.spec.ts` (fixtures generated by `e2e/fixtures/images.ts`) runs in Chromium **and WebKit**
  (new `webkit` project in `playwright.config.ts`, this spec only; WebKit needs `npx playwright install webkit` and, in the cloud
  container, `npx playwright install-deps webkit`). `unlock()` in `e2e/helpers.ts` now clears and refills the passcode until Unlock is
  enabled — in WebKit a fill before hydration was lost and React ignored a refill of the same value.

- 2026-12-11 · B18.3 · Bug fix (no spec change): stitching failed with `NotFoundError` ("A requested file or directory could not be found…").
  **Cause:** the tray kept the `File` objects from the paste / drop and read them later; pasted files and files dragged from the iOS
  Simulator / the macOS screenshot thumbnail are temporary and stop being readable once the event is over. **Fix:** every file from a drop,
  a paste or the file picker goes through `snapshotFiles()` (`src/lib/stitch/snapshot.ts`) in `takeFiles` (step view — the one entry point,
  so single build-shot paste/drop is covered too): `file.arrayBuffer()` is started inside the event and a new in-memory `File` (same name,
  type, date) is used for thumbnails (object URLs), stitching and upload. A file that can't be read at add time gives a toast naming it
  ("Couldn't read <name>. …"); the others still go in.
- 2026-12-11 · B18.3 · Routing uses the number of files given, not the number readable: 2 dropped with 1 unreadable → the readable one goes to the
  tray (like the HEIC case), it is not uploaded alone as a build shot.
- 2026-12-11 · B18.3 · **Test-database safety** (user rule): `DATABASE_URL` in the cloud environment is PRODUCTION. Tests never use it. Vitest setup
  (`tests/unit/setup-db-guard.ts`) and `playwright.config.ts` use `tests/db-guard.ts`: `TEST_DATABASE_URL` (e2e: `TEST_E2E_DATABASE_URL`)
  must be localhost, not the same database as `DATABASE_URL`, with a local `NEON_LOCAL_HTTP_URL`, else they refuse to start; the run's
  `DATABASE_URL` is replaced by the test URL (e2e dev server too); without `TEST_DATABASE_URL` DB unit tests skip and e2e won't start.
  The Neon shim also refuses non-local connection strings; e2e no longer reuses an existing dev server. `scripts/local-db.sh env` now
  exports `TEST_DATABASE_URL`, `TEST_E2E_DATABASE_URL`, `NEON_LOCAL_HTTP_URL`, `NO_PROXY`. Rule added to CLAUDE.md and README.
  Migrations reach production only via the Vercel deploy after merge. Nothing was written to `DATABASE_URL` in this session.
- 2026-12-11 · B18.3 · e2e: `e2e/stitch-temp-files.spec.ts` (Chromium + WebKit): mocked paste / drop events whose files become unreadable as soon
  as the event ends (reverting the fix makes it fail with the same NotFoundError), single and stitched, unreadable-at-add-time files, and the
  normal file picker. Unit: `snapshot.test.ts`, `db-guard.test.ts`.
- 2026-12-11 · B19 · **Fix with Venn proposal replaces Fix in Cursor** (SPEC §9.1 rewritten first). Template id `fix-with-venn-proposal`
  (`prompts/send/fix-with-venn-proposal.md`, `git mv` from `fix-in-cursor.md`); `snag-tasks@8` (`src/lib/exports/tasks.ts` rewritten).
  Old sends keep the label "Fix in Cursor" (`LEGACY_TITLE` in `src/lib/send/titles.ts`) and still count as handed off; no data migration.
  `cursor.zip` → `venn.zip` (`src/server/venn/zip.ts`, file tracing in `next.config.ts`). Formats: `snag-report@10` (Proposal line),
  `snag-export@9` (`proposalUrl`), CSV gains a last column `Proposal link`.
- 2026-12-11 · B19 · Migration **0015_venn** (additive, `IF NOT EXISTS`): `projects.venn_store_key`, `projects.venn_compare_stores text[]`,
  `issues.proposal_url`, enum value `proposals_linked`. Applied to the local test DB only; production gets it via `vercel-build` after merge.
- 2026-12-11 · B19 · **Missing store** (user decision): the task is still made, with `Store: not set — ask me which UAT store before reading
  config (Venn MCP)`. The store can be typed in the dialog (kept per browser + project in `localStorage["snag:venn:<slug>"]`; the team
  also gets **Save to project**) and set in Dashboard → Outputs → **Venn store** (team; UAT key + up to 10 comparison stores).
- 2026-12-11 · B19 · **Proposal links** (user decision): anyone with the link can paste them (Paste from Claude detects `SNAG-n → proposal <url>`
  lines before Jira lines; `POST /api/p/<slug>/proposal-links`); removing one (× on the thread chip, PATCH `proposalUrl: null`) is team only.
  A proposal link counts as handed off in the journey. Timeline: "Proposal created" (link) / "Proposal link removed".
- 2026-12-11 · B19 · Task details: Problem = the description only (≤ 300 chars, no replies) + the platform difference; Expected = attached
  specs, else `Reference (Figma spec)` from the picked node, else no line; Measured per chosen platform; a platform the issue isn't on falls
  back to the issue's own. **Compare**: turning it on ticks all of the project's comparison stores (untick per browser). **Copy image** with
  Both = the card of the first platform where it is still open; Download gives `.md` + both cards. The hub link is no longer added to Copy
  (no links unless chosen). Data-only pages (hub `tasks.md` / `task/<n>.md`, Export-for-Claude `tasks.md`) always include the Figma and
  Snagboard links and have no Task steps. Batch tasks group by screen only (no feature level).
- 2026-12-11 · B19 · Tests: `tests/unit/venn-tasks.test.ts` (16 option combinations × single + batch snapshots, preselection, platform text,
  write-back parsing, rules file), `tests/unit/venn-db.test.ts` (local DB), `e2e/venn-proposal.spec.ts` (replaces `e2e/cursor.spec.ts`).
  All tests ran on the local Postgres; nothing was written to `DATABASE_URL`.
