# Snagboard — Product Spec (single source of truth)

Snagboard is a small web app for **design snagging**: checking a built mobile app against its Figma
designs, screen by screen, and turning every difference into a clear, trackable issue.

- Hosted on **Vercel**, code on **GitHub** (push → auto deploy).
- **No AI at runtime.** The app never calls an AI model. AI (Claude, Cursor) only *uses* its
  outputs and inputs (packages, exports, pasted suggestions).
- Everyone with a project link sees exactly the same project state.

If anything in a prompt contradicts this file, **this file wins**. If this file is unclear,
ask the user — do not guess on data, rules or permissions.

---

## 1. Concepts and words (use these exact names in UI and code)

| Term | Meaning |
|---|---|
| **Package** | A `.snagpkg.zip` file made from a Figma link by the packager (see `PACKAGE-FORMAT.md`). The only way designs enter the app. |
| **Project** | One imported package = one snagging project. Has a public-but-unguessable link. |
| **Category** | A group of screens (e.g. "pdp (product display page)"). Comes from the Figma layout; can be renamed at import. |
| **Screen** | One design frame. Shown as one **step**. Identified by its `key` (Figma node id with `:` → `-`, e.g. `101-530`). |
| **Variant pair** | Two screens that are the same screen in two forms: **phone** (viewport height, e.g. 932) and **full** (unclipped, long). |
| **Build shot** | A screenshot of the real app for a screen, uploaded by a reviewer. A screen can have several over time; the latest is current. |
| **Issue** | A comment pinned to a point or box on the design or on a build shot, with an element name, description and severity. "Comment" in the UI means an issue. |
| **Reply** | A follow-up message in an issue's thread. |
| **First pass** | Walking through every screen once and marking each **Reviewed**. Unlocks the Dashboard. |
| **Round** | One check of one app build. Round 1 starts at import. A new round starts when a new build is ready to re-check. |
| **Specs** | Intended fonts and colours of a screen, from the package annotations. |

## 2. Users and permissions

There are no accounts. Two levels:

| Level | How | Can do |
|---|---|---|
| **Link holder** | Has the project URL. Enters a display name once (stored in `localStorage` + cookie `snag_name`). | View everything; create/edit/move/resolve issues; reply; upload build shots; mark screens reviewed; start re-check of issues; paste suggestions; download exports. |
| **Team (unlocked)** | Entered `TEAM_PASSCODE` once on this browser (signed httpOnly cookie `snag_team`, 30 days). | Everything above, plus: list all projects on `/`, import packages, rename/archive/delete projects, delete screens, start a new round, finish first pass early, accept/reject Claude suggestions in bulk, paste Jira keys, use the write API with header `x-snag-passcode`. |

Rules:
- Names are trust-based (not verified). Show them, never use them for permission.
- Project URLs use a 12-char random slug (nanoid, url-safe alphabet without look-alike chars). The slug is the access key; never list projects to non-team users.
- All pages send `X-Robots-Tag: noindex, nofollow`.
- Mutating requests: zod-validated, same-origin check (`Origin` header must match host), SameSite=Lax cookies. Constant-time passcode compare; max 5 failed unlocks per IP per 10 minutes (stored in DB).
- Never hard-delete issues or replies from the UI: soft delete (`deletedAt`) with an Undo toast (8 s). Only a team user can permanently delete a whole project, by typing its name to confirm.

## 3. Stack (fixed — do not swap without asking)

- Next.js (latest stable, App Router, TypeScript strict), React Server Components for first render.
- Tailwind CSS + shadcn/ui (Radix) components. Font: Inter. Icons: lucide-react.
- Database: **Neon Postgres** via Vercel Marketplace (`DATABASE_URL`), **Drizzle ORM** + drizzle-kit migrations, `@neondatabase/serverless` driver.
- Files: **Cloudflare R2** (S3 API, `@aws-sdk/client-s3`) behind a small storage adapter (`src/server/storage`, drivers `r2` and `local`, chosen by `STORAGE_DRIVER`; default `local` in dev/test, `r2` in production). Every file is publicly readable at `R2_PUBLIC_URL/<key>`. Large files are uploaded **from the browser directly to storage** with short-lived **presigned PUT URLs** from `POST /api/uploads` (Vercel functions accept at most 4.5 MB request bodies); the signature binds path, content type and exact size. The client posts metadata to our API after each upload. The `local` driver keeps files under `./.storage`, served and signed by `/api/storage/*` (dev and tests only; unit tests and e2e always use it).
- Validation: **zod**. The package schema lives in `shared/package-schema.ts` and is used by both the app and the packager.
- Data fetching on the client: SWR. Live-ish sync = polling every 10 s while the tab is visible + revalidate on focus. No websockets.
- `sharp` for server-side image work (crops, compare images) and in the packager.
- Tests: Vitest (unit), Playwright (e2e against `npm run dev` with a generated sample package).

Env vars (document all in `.env.example`):
`DATABASE_URL`, `TEAM_PASSCODE`, `SESSION_SECRET` (32+ random chars), `NEXT_PUBLIC_APP_NAME` (default "Snagboard"), `NEXT_PUBLIC_JIRA_BASE_URL` (optional, e.g. `https://yourco.atlassian.net`); storage: `STORAGE_DRIVER` (`r2` | `local`), `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` (all required for `r2`), optional `R2_JURISDICTION` (`eu` | `fedramp`: bucket created in that jurisdiction → S3 endpoint `https://<R2_ACCOUNT_ID>.<R2_JURISDICTION>.r2.cloudflarestorage.com`), optional `STORAGE_LOCAL_URL` / `STORAGE_LOCAL_DIR` (local driver); and for the packager only: `FIGMA_TOKEN`, `SNAGBOARD_URL` (e.g. `https://snagboard-six.vercel.app`; it also uses `TEAM_PASSCODE` and the R2 vars to publish).
Validate env at startup with zod and show a clear error page listing what is missing.

## 4. Data model (Postgres)

All ids are text. Timestamps `timestamptz` default now. Every mutable row has `updatedAt` and `version int` (optimistic concurrency).

- **projects**: `id` (uuid), `slug` (unique, 12), `name`, `figmaFileKey`, `figmaFileName`, `figmaRootNodeId`, `figmaUrl`, `packageVersion`, `device` (jsonb `{width, viewportHeight}`), `status` (`importing` | `ready` | `archived`), `currentRound` (int, default 1), `firstPassCompletedAt` (nullable), `createdBy`, timestamps, `version`, `deletedAt`.
- **categories**: `id`, `projectId`, `key`, `name`, `position`.
- **screens**: `id`, `projectId`, `categoryId`, `key` (unique per project), `figmaNodeId`, `figmaName`, `displayName`, `stateLabel` (nullable), `position` (global order), `frameW`, `frameH`, `imageUrl`, `imageW`, `imageH`, `imageScale`, `thumbUrl`, `thumbW`, `thumbH`, `annotationsUrl`, `variantGroupKey` (nullable), `variantKind` (`phone` | `full` | null), `reviewedAt`, `reviewedBy` (nullable), timestamps, `version`, `deletedAt`.
- **build_shots**: `id`, `screenId`, `round`, `url`, `width`, `height`, `uploadedBy`, `createdAt`, `deletedAt`. Current build shot = latest non-deleted.
- **issues**: `id`, `projectId`, `screenId`, `number` (sequential per project, shown as `#12`, never reused), `target` (`design` | `build`), `buildShotId` (when target=build), `shape` (`pin` | `box`), `x`, `y`, `w`, `h` (floats 0..1, relative to the target image; `w`,`h` null for pins), `elementName`, `body`, `severity` (`P1` | `P2` | `P3`, default `P2`), `status` (`suggested` | `open` | `resolved` | `wont_fix`), `source` (`human` | `claude`), `roundCreated`, `lastConfirmedRound` (nullable), `jiraKey` (nullable), `authorName`, `resolvedAt`, `resolvedBy`, timestamps, `version`, `deletedAt`.
- **replies**: `id`, `issueId`, `authorName`, `body`, `createdAt`, `deletedAt`.
- **events** (audit + undo + dashboard): `id`, `projectId`, `issueId` (nullable), `screenId` (nullable), `type` (`issue_created` | `issue_edited` | `issue_moved` | `status_changed` | `issue_deleted` | `issue_restored` | `reply_added` | `screen_reviewed` | `screen_unreviewed` | `build_shot_added` | `round_started` | `first_pass_completed` | `suggestions_imported` | `jira_keys_set`), `by`, `data` (jsonb, e.g. `{from, to}`), `createdAt`.
- **auth_attempts**: `ip`, `createdAt`, `ok` (bool).
- **inbox_packages** (packages waiting to import, SPEC §10): `packageId` (pk), `name`, `fileName`, `createdAt` (package build time), `screens`, `size`, `figmaUrl`, `url` (public zip URL), `publishedAt`.

Indexes: `screens(projectId, position)`, `issues(projectId, status)`, `issues(screenId)`, unique `issues(projectId, number)` — get the next number inside a transaction (`select max(number)+1 … for update` on the project row).

Annotations are **not** stored in the DB: they are JSON files in storage (`annotationsUrl`), fetched on demand and cached.

## 5. Statuses, rounds and numbers (exact rules)

- New human issue → `open`. New issue from Claude (pasted or via API with `source: "claude"`) → `suggested`.
- `suggested` issues are shown dashed and purple, are **excluded from all counts and exports** except the "Suggested" counter, and must be **Accepted** (→ `open`) or **Rejected** (→ soft-deleted) by a person.
- Allowed transitions: `suggested→open`, `open→resolved`, `open→wont_fix`, `resolved→open` (reopen), `wont_fix→open`. Anything else is rejected by the API with 409.
- **Round**: `project.currentRound` starts at 1. "Start new round" (team only, confirm dialog) increments it and logs `round_started`.
- **Re-check** (any link holder) in the current round: for each open issue with `roundCreated < currentRound`, the reviewer picks **Still there** (sets `lastConfirmedRound = currentRound`) or **Fixed** (→ `resolved`).
- Dashboard numbers (all exclude soft-deleted and `suggested`):
  - **Open** = status `open`.
  - **Persisting** = open AND `roundCreated < currentRound` AND `lastConfirmedRound = currentRound`.
  - **Not re-checked yet** = open AND `roundCreated < currentRound` AND (`lastConfirmedRound` is null or `< currentRound`).
  - **New this round** = `roundCreated = currentRound` (any non-suggested status).
  - **Resolved** = status `resolved` (total, and "this round" = `resolved` event in this round).
  - **Won't fix** = status `wont_fix`.
  - **Suggested** = status `suggested`.
- **First pass**: complete when every non-deleted screen has `reviewedAt`, OR a team user clicks "Finish first pass now". Sets `firstPassCompletedAt` once (never unset automatically).

## 6. Screens and navigation

Routes:
- `/` — team: project list + "New project". Others: short page "Ask your team for a project link" + unlock form.
- `/import` — import wizard (team only).
- `/p/[slug]` — project entry (decides where to open, see below).
- `/p/[slug]/s/[screenKey]` — a step. Query `?issue=12` opens and centres that issue.
- `/p/[slug]/dashboard` — dashboard.
- `/p/[slug]/brief.md` — read-only Markdown brief for AI (see §9).

**Where a project opens** (`/p/[slug]`):
1. If `localStorage["snag:last:<slug>"]` has a screen key that still exists → open it, with a small toast "Resumed where you left off · Go to start".
2. Else if the first pass is complete → Dashboard.
3. Else → first screen (by position) without `reviewedAt`, or the first screen.

The URL always reflects the current screen and open issue, so a copied link shows the other person exactly that. Pages render on the server with real data — never a blank screen or a spinner-only first paint. Unknown slug / deleted project → clear "Project not found" page.

### 6.1 Step view layout

```
┌ Top bar: Project name · Category › Screen name (state) · Step 12/98 · ◀ ▶ · [✓ Reviewed] · Map · Dashboard · Share · ⋯ ┐
├──────────────────────────────── Canvas (grey, space around) ─────────────────────────┬── Side panel ──┤
│  Specs legend      │  DESIGN image            │  BUILD image or drop zone          │ Issues | Specs │
│  (fonts, colours)  │  (pins/boxes on top)     │  (pins/boxes on top)               │                │
└──────────────────────────────────────────────────────────────────────────────────────┴────────────────┘
```

- **Canvas**: neutral grey background with generous space around images. Design left, build right, same display width (build shot scaled to the design width). Long screens scroll vertically. Zoom: Fit width (default), 50/75/100/150/200 %, Ctrl/Cmd+wheel, `+`/`-`/`0`. Pan: scroll / trackpad, Space+drag, or the Hand tool.
- **Sync scroll** toggle (on by default) keeps design and build at the same relative scroll position.
- **Overlay** mode: build shot drawn on top of the design with an opacity slider (0–100 %, default 50 %) and a "Difference" blend toggle. Pins of both targets stay visible.
- **Build drop zone** (when no build shot): drag & drop, click to choose, or paste (Cmd/Ctrl+V anywhere on the step). Accept PNG/JPG/WebP up to 15 MB. Warn (don't block) if the shot's aspect ratio differs from the design's by more than 15 % ("Looks like a different screen size or a cropped screenshot"). "Replace build shot" keeps the old one in history; issues on the old shot show "On an older build shot" with a link to view it.
- **Specs legend** (left margin): fonts (family, weight/style, size/line height, letter spacing, name if known, use count) and colours (swatch, hex, name if known, use count). Click a row → highlight matching elements on the design. Copy buttons on hex values.
- **Specs overlay** toggle (`S`): thin outlines on text elements of the design; hover shows `Gotham Medium · 14/14 · ls 1 · #3D3935 (Charcoal)`.
- **Side panel**, tab **Issues**: this screen's issues, newest first, filter by status; each row: `#number`, severity chip, element name, first line, author, status. Click → focuses the pin. Tab **Specs**: same content as the legend, larger.
- **Reviewed**: button in top bar + `R`. "Mark reviewed & next" is the primary action at the end of a step. Reviewed screens show a check in the map.
- Prefetch the next screen's image.

### 6.2 Issues (comments) — interaction rules

Tools in a small floating toolbar: **Comment** (`C`, default) and **Hand** (`H`). Shortcuts never fire while typing in an input.

- **Create**: in Comment mode, click on an image → pin; click-drag (> 8 px) → box. A draft popover opens next to it:
  - **Element** (required, 2–60 chars). Autocomplete shows suggestions from the annotations: text layers whose box contains the click point (smallest first), then all layer names on the screen. Free text allowed.
  - **What's wrong** (required, 3–2000 chars, plain text, line breaks kept).
  - **Severity** P1 / P2 / P3 (default P2). Helper text: P1 = broken or wrong content/function · P2 = visibly different from design · P3 = polish.
  - Target is set by which image was clicked (Design / Build) and shown in the popover.
  - Save: button or Cmd/Ctrl+Enter. Cancel: Esc. Closing a draft with text asks "Discard this comment?".
  - First time: if no name is set, ask for it before saving (then remember it).
- **Pins** are numbered circles (`12`) coloured by severity (P1 red, P2 amber, P3 blue); resolved = green with check, wont_fix = grey, suggested = purple dashed. Boxes are outlined rectangles with the number badge at the top-left corner.
- **Move**: drag a pin or box (4 px threshold before a drag starts, so clicks don't move things). Boxes resize from corner handles. Positions save on drop (`issue_moved` event) with an Undo toast.
- **Thread** (click a pin): element, body, severity, status, author, time, replies, reply box. Actions: Edit (author name match is *not* required — trust-based), change severity, Resolve / Won't fix / Reopen, Delete (soft, Undo toast), Copy link (`/p/slug/s/key?issue=12`).
- **Concurrency**: every write sends `version`. On mismatch the API returns 409 with the latest row; the UI shows "Someone else changed this — updated to the latest" and keeps the user's unsaved text in the box.
- Show/hide filters on canvas: All · Open only · Mine. Resolved pins hidden by default in Open-only.

## 7. Map (modal)

Open with the **Map** button or `M`; close with Esc or click outside. Purpose: see the whole project and jump anywhere.

- Columns per category (category name + counts), screens in project order, as thumbnail cards (thumbs are cropped to the top for long screens).
- Each card: thumbnail, display name, state label, badges: open issues count (coloured by highest open severity), ✓ reviewed, camera icon if a build shot exists, "suggested" count if any. Under the thumbnail: up to 3 lines `#12 Price — wrong colour`, then "+4 more".
- Current screen highlighted. Click card → go to the screen (closes the map). Click an issue line → go to the screen with that issue open.
- Top of the map: search box (focus on open; type to filter by name/state/element; Enter jumps to the first match), filters: All · Not reviewed · With open issues · With build shot · Missing build shot. Thumbnail size slider (S/M/L), remembered in localStorage.
- Must stay fast with 150 screens (lazy-load thumbnails).

## 8. Dashboard

- Before the first pass is complete: shows a progress card "First pass: 34 / 98 screens reviewed" with a button "Continue reviewing" and (team only) "Finish first pass now". Other sections are visible but greyed with the text "Unlocks after the first pass".
- After: the project opens on the dashboard (unless resuming). Contents:
  1. Number tiles: Open · Persisting · Not re-checked yet · New this round · Resolved · Won't fix · Suggested (each tile links to a filtered issue list).
  2. Round card: "Round 2 · re-checked 23 / 40 open issues" + **Start re-check** (enters re-check mode) + (team) **Start new round**.
  3. By severity (P1/P2/P3 open) and By category table (open / resolved / total).
  4. "Screens with most open issues" (top 8, click to jump).
  5. Issue list with filters (status, severity, category, round, source, has Jira key) and search; rows link to the issue.
  6. Outputs: buttons for each export (§9) + "Paste Claude suggestions" + (team) "Paste Jira keys".
- **Re-check mode**: walks only screens that have open issues from earlier rounds; the side panel shows each such issue with big **Still there** / **Fixed** buttons; progress shown in the top bar; exit any time.

## 9. Outputs (no AI needed; designed to be used by AI too)

All exports default to `status=open` and accept filters `status, severity, category, round, source, hasJira`. Each is a plain GET that works from a browser link.

- `GET /api/p/[slug]/export.md` — Markdown snag report for humans and for Cursor/Claude to create Jira tickets. Format in `PACKAGE-FORMAT.md` → "Snag report format". Stable ordering: category order, screen position, issue number.
- `GET /api/p/[slug]/export.csv` — Jira CSV import (columns: Summary, Description, Priority, Labels, Snag ID, Screen, Figma link, Snag link, Image link). Priority mapping P1→High, P2→Medium, P3→Low. UTF-8 with BOM.
- `GET /api/p/[slug]/export.json` — full machine-readable dump (schema version `snag-export@1`): project, categories, screens (with image/thumb/annotations URLs, current build shot), issues with replies, counts.
- `GET /api/p/[slug]/issues/[number]/crop.png` — image of the issue area: target image cropped to the box (or 600×600 design px around a pin) with the pin/box drawn, plus 40 px padding. Used as Jira attachment link.
- `GET /api/p/[slug]/s/[screenKey]/compare.png?tile=N` — design and current build shot side by side at 600 px width each, sliced into tiles of max 1600 px height (tile 1..n; response header `X-Tile-Count`). For AI visual review.
- `GET /p/[slug]/brief.md` — short Markdown brief: project facts, counts, how to read the data, list of screens with their URLs (step, image, compare tiles, annotations) and open issues. Data only — no instructions to AI inside.
- **Paste Claude suggestions** dialog: accepts the JSON format in `PACKAGE-FORMAT.md` → "Suggestions format". Validates, shows a preview table (screen, element, severity, text, position), then creates them as `suggested` issues. Unknown screen keys are listed as errors and skipped, never guessed.
- **Paste Jira keys** dialog (team): lines like `#12 ABC-123` or JSON `{"12":"ABC-123"}`. Preview, then sets `jiraKey`. Issues with a Jira key show it as a chip linking to `JIRA_BASE_URL/browse/KEY` if `NEXT_PUBLIC_JIRA_BASE_URL` is set.
- **Write API** (for Claude Code / scripts, header `x-snag-passcode`): `POST /api/p/[slug]/suggestions` (same JSON as the paste dialog), `PATCH /api/p/[slug]/issues/[number]` (`jiraKey`, `status`, `severity`; `version` required except when the body only sets `jiraKey`). Documented in `docs/API.md` (written during build).

## 10. Import (wizard, team only)

1. **Choose package**: either pick one from **Packages waiting to import** (the *inbox*: zips the packager uploaded
   to storage under `inbox/<packageId>/` and registered in `inbox_packages` via `POST /api/inbox`; the list comes from the
   database, never from listing the bucket), listed newest first with name, date, size, screen count; `/import?inbox=<packageId>`
   preselects one) or drop/choose a `.snagpkg.zip` file. Inbox zips are downloaded by the browser from their public storage URL.
   After a successful import the inbox entry and its zip are deleted; the list also has a Delete button per package. Parsed in the browser (JSZip). Validate `manifest.json` with the shared zod schema; check every referenced file exists and image sizes match the manifest. Errors are shown as a readable list; nothing is uploaded until the package is valid.
2. **Summary**: project name (prefilled `<figmaFileName> — <rootNodeName>`), Figma link, counts per category, package warnings.
3. **Phone vs full length — step 1 of 2** (only if `variantGroups` is not empty): "We found N screens that exist twice: as a phone view and as a full-length view." Choice: **Full length only (recommended — no double work)** · **Phone view only** · **Both**.
4. **Phone vs full length — step 2 of 2**: grid of the pairs (both thumbnails side by side, similarity %, names). Each pair has a segmented control `Full | Phone | Both | Not the same screen` preset from step 1. "Not the same screen" keeps both as separate normal screens. Also lists **identical duplicates** (`duplicateGroups`) with "keep first" preselected.
5. **Screens**: categories as collapsible lists with checkboxes per screen (all on), category rename, category reorder (up/down). Counter "Importing 84 screens".
6. **Import**: creates the project (`status=importing`), uploads images/thumbs/annotations to storage (`projects/<projectId>/…`, concurrency 4, 3 retries with backoff), then registers screens in batches (≤ 2.5 MB per request). Progress bar with counts. Import is **idempotent and resumable**: screens are unique by `(projectId, key)`; if the tab closes, the project list shows "Import incomplete — Resume" which asks for the same package again (checked by `packageId`) and continues. On success → `status=ready` → open the first step.

## 11. UI style

Simple, calm, professional. Light theme only (v1). Neutral greys, one accent (indigo-600), white panels with 1 px borders and 8–12 px radius, 8 px spacing grid, Inter 14 px base. Severity colours as in §6.2. Empty states always say what to do next. Every destructive action is either undoable (toast) or confirmed (dialog). A `?` shortcut sheet lists all shortcuts. Works best on desktop ≥ 1280 px; on narrow screens show a usable read-only layout (single image, issues below).

## 12. Quality bar

- Type-safe end to end; no `any` in app code.
- Every API route: zod input validation, consistent error JSON `{error: {code, message}}`, correct status codes (400/401/403/404/409/413/422).
- Loading skeletons only after first server render; optimistic updates for issue create/move/status with rollback on error.
- Accessibility: buttons are buttons, focus rings visible, dialogs trap focus, pins reachable via the side panel list.
- Performance: 150-screen project loads the step page in < 2 s on a normal connection; images have explicit sizes.
- Tests listed in each build prompt must pass before the prompt is marked done.
