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
| **Platform** | `ios` or `android` (UI: "iOS", "Android"). A project checks one or both (project setting `platforms`, default both). |
| **Build shot** | A screenshot of the real app for a screen **on one platform**, uploaded by a reviewer. Each screen has its own history per platform; the latest per platform is current. |
| **Issue** | A comment pinned to a point or box on the design or on a build shot, with an element name, description, severity, the platforms it affects (one or both, each with its own status) and an optional assignee. "Comment" in the UI means an issue. |
| **Reply** | A follow-up message in an issue's thread. |
| **First pass** | Walking through every screen once **on every enabled platform** and marking each **Reviewed**. Unlocks the Dashboard. |
| **Round** | One check of one app build. Round 1 starts at import. A new round starts when a new build is ready to re-check. |
| **Specs** | Intended fonts and colours of a screen, from the package annotations. |
| **Issue type** | Optional tag on an issue: Colour · Font · Spacing · Missing · Copy · Layout · Behaviour (values `colour`, `font`, `spacing`, `missing`, `copy`, `layout`, `behaviour`). |
| **Inspector** | Card at the top of the step's side panel showing the specs of the hovered design element or the picked pixel colour. |
| **Send** | Handing a set of issues to a person or tool with the **Send to…** dialog: a task template (`prompts/send/*.md`) plus the issue data. |
| **Feature** | Something to check across screens: a feature, module, flow or third-party integration (kinds `feature` · `module` · `flow` · `integration`, e.g. GWP, Recharge). Defined once in the team-wide **feature catalogue**, detected on screens by name rules (§8.3). |
| **Feature status** | Per feature, per platform: Not checked · Works · Has issues · Not in this build · Out of scope (`not_checked`, `works`, `has_issues`, `not_in_build`, `out_of_scope`). |
| **States to check** | A feature's checklist (e.g. GWP: Not reached · Reached · Options · Redeemed · Out of stock), ticked per platform with name + time. |
| **Duplicate** | An issue marked "duplicate of #12" (`duplicateOf`). It keeps its own statuses, collapses under its original in lists, and is left out of every count, the CSV and handoff sends (§5). |
| **Export for Claude** | One ZIP (or the live link `/p/[slug]/claude.md`) with everything Claude needs about a scope of issues: data-only Markdown, `data.json` and issue cards (§9.2). |
| **Issue card** | `SNAG-<n>.png`: the design crop and the build crop side by side at equal scale, the pin or box drawn on both, and a caption strip (§9.2). |
| **Journey** | The project's 8 stages (§8.4), derived from data: Imported · Features · Screenshots · Review · Triage & hand off · Fixing · Re-check · Ready for sign-off. Each is done / current / to do / skipped. |
| **Next step** | One sentence + one primary button + one secondary link, picked by the rule list in §8.4. |
| **Screen status** | Per screen per platform: Not reviewed · Reviewed · Has open issues · All fixed ✓ (§7). |
| **Severity confirmed** | A person has confirmed an issue's severity. Set on issues a person creates; Claude's severities need a person before hand-off (§6.2). |
| **Spot-check** | In round ≥ 2, a build shot uploaded this round on a screen that has nothing to re-check. Optional; never blocks a stage. |
| **Occurrence** | Where a feature appears: a screen, with a box (from a component or layer) or the whole screen (frame name match, or added by hand). |
| **Getting started guide** | The 7-step click-through on `/` (§8.6): everyone sees it; the team sees it above the project list; also from ? → "Getting started guide". Done marks are per browser. |
| **Claude hub** | Read-only Markdown pages (each with a `.json` twin) about one project, for Claude, at `/c/<claude key>/…` (format `snag-hub@1`, §9.3). Always current. |
| **Claude key** | A 24-char random key in the hub URL, separate from the project slug. The team enables, disables and rotates it (§8.7). |
| **Baseline** | The Export for Claude ZIP uploaded as a Claude Project's Knowledge (preset **Project baseline**, §9.2). The hub is current; the baseline may be older. |
| **Design notes** | Context from the Figma file around a screen (`designContext`, PACKAGE-FORMAT §1): its section and category heading, labels above it, notes/stickies near it, **category notes** (a note between a category heading and that category's first row of screens applies to every screen in the category), Dev Mode annotations on its layers, descriptions of the components it uses and (optional) Figma comments pinned inside it. Each note keeps its source and Figma node. Data only; refreshed with Refresh design data. A component description that is identical on 2 or more screens of a project is a **shared component note**: shown once in a project-level "Shared component notes" section (S1, S2, …) and only referenced per screen. |
| **Lightbox** | The large image viewer that opens from any screen or issue thumbnail (§11.1): ← → through the current set, zoom, pan, design vs build side by side. |
| **Element** | The Figma node an issue is about (§6.2): node id, path (`Header › Actions › Close icon`), type, kind (text · icon · container · image · shape), box and its spec, copied "from Figma" when the issue is created. Picked by hover, by the breadcrumb / picker, or through the Align transform on a build shot. Needs a package with the element **tree** (PACKAGE-FORMAT §1, B16); older packages only offer names. |
| **Visual facts** | Measured by the server on build-side issues (§9.4): build colours at the pin / in the box, the expected colour, ΔE and match, box size and offset vs the annotated element. Shown as **Measured**. |

## 2. Users and permissions

There are no accounts. Two levels:

| Level | How | Can do |
|---|---|---|
| **Link holder** | Has the project URL. Enters a display name once (stored in `localStorage` + cookie `snag_name`). | View everything; create/edit/move/resolve issues; reply; upload build shots; mark screens reviewed; start re-check of issues; paste new suggestions (Paste from Claude: `new` items and `snag-suggestions@1`); download exports and Export for Claude; mark an issue as a duplicate; set assignees; use Send to…; set issue types; confirm an issue's severity (one or a selection); Skip / Mark done the Features stage and Mark handed off the current round (§8.4; each with Undo); align a build shot in Overlay; set feature status, tick feature states, edit feature notes/assignee, add a catalogue feature to the project or attach it to a screen, link an issue to a feature; open **Set up Claude project** and tick its steps, download the baseline, **Copy card for Claude**. |
| **Team (unlocked)** | Entered `TEAM_PASSCODE` once on this browser (signed httpOnly cookie `snag_team`, 30 days). | Everything above, plus: list all projects on `/`, import packages, rename/archive/delete/**duplicate** projects, change a project's platforms, delete screens, start a new round, finish first pass early, accept/reject Claude suggestions in bulk, paste Jira keys, apply Claude changes to existing issues (`snag-changes@1` rows that set severity, type, status, assignee, duplicateOf or jiraKey), use the write API with header `x-snag-passcode`, manage the feature catalogue (`/catalogue`: add, edit, deactivate, import from Excel/CSV, export), map or ignore unmapped component names (team-wide), Re-detect features, Refresh design data, enable / disable / rotate the project's **Claude key** and see the hub link and when it was last used. |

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

- **projects**: `id` (uuid), `slug` (unique, 12), `name`, `figmaFileKey`, `figmaFileName`, `figmaRootNodeId`, `figmaUrl`, `packageVersion`, `device` (jsonb `{width, viewportHeight}`), `status` (`importing` | `ready` | `archived`), `currentRound` (int, default 1), `platforms` (`platform[]`, ≥ 1, default `{ios,android}`), `firstPassCompletedAt` (nullable), `lastClaudeExportAt` (nullable; set when an Export for Claude ZIP starts), `createdBy`, timestamps, `version`, `deletedAt`.
- **categories**: `id`, `projectId`, `key`, `name`, `position`.
- **screens**: `id`, `projectId`, `categoryId`, `key` (unique per project), `figmaNodeId`, `figmaName`, `displayName`, `stateLabel` (nullable), `position` (global order), `frameW`, `frameH`, `imageUrl`, `imageW`, `imageH`, `imageScale`, `thumbUrl`, `thumbW`, `thumbH`, `annotationsUrl`, `designContext` (jsonb, nullable: `{section, heading, items: [{source, text, nodeId, nodeName?, author?, createdAt?, resolved?}]}` — a copy of the annotations' `designContext`, PACKAGE-FORMAT §1, set at import and by Refresh design data; null = the package had none), `variantGroupKey` (nullable), `variantKind` (`phone` | `full` | null), per platform `reviewedIosAt`/`reviewedIosBy` and `reviewedAndroidAt`/`reviewedAndroidBy` (nullable), timestamps, `version`, `deletedAt`.
- **build_shots**: `id`, `screenId`, `platform`, `round`, `url`, `width`, `height`, `uploadedBy`, `overlay` (jsonb, nullable: `{dx, dy, scale}` — offset in design px, scale × the fitted width; null = not aligned), `overlayUpdatedAt` (nullable), `createdAt`, `deletedAt`. Current build shot = latest non-deleted **per (screen, platform)**.
- **issues**: `id`, `projectId`, `screenId`, `number` (sequential per project, shown as `#12`, never reused), `target` (`design` | `build`), `buildShotId` (when target=build), `shape` (`pin` | `box`), `x`, `y`, `w`, `h` (floats 0..1, relative to the target image; `w`,`h` null for pins), `elementName`, `body`, `severity` (`P1` | `P2` | `P3`, default `P2`), `status` (`suggested` | `open` | `resolved` | `wont_fix`; overall, derived — see §5), `platformState` (jsonb, one entry per platform the issue is on: `{status, resolvedAt, resolvedBy, resolvedRound?, lastConfirmedRound, place?}`; `resolvedRound` = the project round when it was resolved; `place` = `{buildShotId, x, y, w, h}` when the pin was moved on that platform's build shot), `source` (`human` | `claude`), `roundCreated`, `jiraKey` (nullable), `assignee` (nullable, 2–40 chars, free text), `type` (nullable enum, see §1), `expectedSpecs` (jsonb, nullable: the annotated element the issue was created over — `{kind: "text"|"layer", nodeId, name, box, font?, color?, colorName?, styleName?}`, frame px), `lastSentAt`, `lastSentTo` (nullable, template id), `featureId` (nullable → `feature_catalogue`; the feature the issue is about, §6.2), `duplicateOf` (nullable int: the number of the original issue in the same project, §5), `element` (jsonb, nullable: `{v: 1, source: "hover"|"picker"|"alignment"|"custom", nodeId|null, name, path|null, type|null, kind|null, box|null, componentName?, variant?, spec|null, parent?: {nodeId, name, autoLayout?}, approx?}` — the design node the issue is about (§1 Element), frame px, `spec` in readable keys copied from the tree at creation or retarget; `custom` = a typed name without a node; `approx: true` = picked through the shared-width guess on a build shot without a saved alignment; `expectedSpecs` is derived from it — the text spec for a text node, else `{kind: "layer", nodeId, name, box}`), `severityConfirmedAt`, `severityConfirmedBy` (nullable; set when a person creates the issue, changes its severity or clicks Confirm severity; cleared when Claude sets the severity — Paste from Claude changes or the write API without `severityConfirmed: true`; accepted suggestions start unconfirmed), `authorName`, timestamps, `version`, `deletedAt`. `x, y, w, h, buildShotId` are the position where the issue was created (on the design, or on the creating platform's build shot).
- **replies**: `id`, `issueId`, `authorName`, `body`, `createdAt`, `deletedAt`.
- **events** (audit + undo + dashboard): `id`, `projectId`, `issueId` (nullable), `screenId` (nullable), `type` (`issue_created` | `issue_edited` | `issue_moved` | `status_changed` | `issue_deleted` | `issue_restored` | `reply_added` | `screen_reviewed` | `screen_unreviewed` | `build_shot_added` | `round_started` | `first_pass_completed` | `project_copied` | `suggestions_imported` | `jira_keys_set` | `issues_sent` | `changes_applied` | `journey_marked`), `by`, `data` (jsonb, e.g. `{from, to}`; platform-specific events carry `data.platform`), `createdAt`. Changes applied from Claude (§9) are ordinary events with `data.source = "claude"`, `data.batch` and `data.note`; `changes_applied` holds the batch summary (`{batch, note, source, changes: [{number, field, platform?, from, to}], created: [numbers]}`); an undo logs another `changes_applied` with `undoOf`. `journey_marked` holds `{mark: "features_skipped" | "features_done" | "handed_off", round, undo?}`.
- **auth_attempts**: `ip`, `createdAt`, `ok` (bool).
- **inbox_packages** (packages waiting to import, SPEC §10): `packageId` (pk), `name`, `fileName`, `createdAt` (package build time), `screens`, `size`, `figmaUrl`, `url` (public zip URL), `publishedAt`.
- **feature_catalogue** (team-wide, not per project): `id`, `key` (unique kebab of the name at creation, never changes — used in the Jira label `feature-<key>` and in URLs), `name` (unique, case-insensitive), `kind` (`feature` | `module` | `flow` | `integration`), `vendor` (nullable), `matchRules` (jsonb string[]: a keyword or `/regex/`, §8.3), `statesToCheck` (jsonb string[]), `notes` (nullable), `active` (bool, default true), timestamps, `version`. Never deleted (deactivate instead). Seeded from `shared/feature-catalogue.seed.json` when the table is empty.
- **feature_ignored_names** (team-wide): `name` (pk, normalised as in §8.3), `displayName`, `createdBy`, `createdAt`.
- **project_features**: `id`, `projectId`, `featureId`, `platformState` (jsonb `{ios?, android?: {status, by, at, states: {<state>: {by, at}}}}`; a missing platform or status = Not checked), `notes` (nullable), `assignee` (nullable, 2–40 chars), timestamps, `version`. Unique `(projectId, featureId)`. One row per feature detected in or added to the project.
- **feature_occurrences**: `id`, `projectId`, `featureId`, `screenId`, `box` (jsonb `{x, y, w, h}` frame px; null = the whole screen), `source` (`auto` | `manual`), `matchedName`, `matchedVia` (nullable: `label` | `note` | `annotation` | `component` — the design note an `auto` occurrence was found in, §8.3; null = a name), `createdAt`. Re-detect replaces `auto` rows only.
- **claude_hubs** (one row per project, created on first use): `projectId` (pk → projects, cascade), `key` (nullable, unique; 24 chars of the slug alphabet), `enabled` (bool, default false), `keyCreatedAt`, `lastUsedAt` (written at most every 5 minutes), `setup` (jsonb `{steps: {project?, instructions?, baseline?, hub?, question?: {by, at}}}` — the wizard's ticks), `baseline` (jsonb, nullable `{at, by, round, lastIssueNumber}` — set when a Project baseline ZIP starts), timestamps.
- **rate_limits**: `bucket` (e.g. `hub:<key>`), `windowStart` (minute), `count`; pk `(bucket, windowStart)`; rows older than a day are trimmed.
- **issues** also has `visualFacts` (jsonb, nullable; §9.4): `{v, <platform>?: {at, buildShotId, mapped, colour: {sampled, dominant, ink?, expected?, deltaE?, match?}, size?: {box: {w, h}, expected: {w, h}, dw, dh}, offset?: {dx, dy}}}` in design px. Writing it bumps `updatedAt`, never `version`.
- **projects** also has `copiedFrom` (jsonb, nullable; §10.1: `{projectId, name, slug, packageId, at, options: {issues, buildShots, progress}, progress?: {copied, total, missing}}` — set on a duplicate; `progress` exists only while its files are still being copied) and `featureDetection` (jsonb, nullable: `{at, screens, screensWithComponents, unmapped?}` — the last detection run; `unmapped` = unmapped component names, written by every run and refreshed whenever the unmapped list is computed) and `journey` (jsonb, nullable: `{featuresSkipped?: {by, at}, featuresDone?: {by, at}, handedOff?: {"<round>": {by, at}}}`, §8.4).

Indexes: `screens(projectId, position)`, `issues(projectId, status)`, `issues(screenId)`, unique `issues(projectId, number)` — get the next number inside a transaction (`select max(number)+1 … for update` on the project row).

Annotations are **not** stored in the DB: they are JSON files in storage (`annotationsUrl`), fetched on demand and cached.

## 5. Statuses, rounds and numbers (exact rules)

- New human issue → `open`. New issue from Claude (pasted or via API with `source: "claude"`) → `suggested`.
- `suggested` issues are shown dashed and purple, are **excluded from all counts and exports** except the "Suggested" counter, and must be **Accepted** (→ `open`) or **Rejected** (→ soft-deleted) by a person.
- **Per platform**: each platform of an issue has its own status (`suggested` | `open` | `resolved` | `wont_fix`) and the transitions below apply per platform. **Overall status** = `suggested` if suggested, else `open` if any platform is open, else `resolved` if any is resolved, else `wont_fix`. Accept/Reject act on the whole issue.
- A new issue is on the platform that was shown when it was created. **Also on <other platform>** adds that platform with status `open`; **Remove from <platform>** is allowed while another platform remains (Undo toast).
- Allowed transitions: `suggested→open`, `open→resolved`, `open→wont_fix`, `resolved→open` (reopen), `wont_fix→open`. Anything else is rejected by the API with 409.
- **Round**: `project.currentRound` starts at 1. "Start new round" (team only, confirm dialog) increments it and logs `round_started`.
- **Re-check** (any link holder) in the current round, per platform: for each issue open on that platform with `roundCreated < currentRound`, the reviewer picks **Still there** (sets that platform's `lastConfirmedRound = currentRound`) or **Fixed** (that platform → `resolved`). There is one round counter for both platforms.
- Dashboard numbers (all exclude soft-deleted and `suggested`). Each number exists per platform (using that platform's status and `lastConfirmedRound`); the project-wide number counts an issue once if it matches on any enabled platform:
  - **Open** = status `open`.
  - **Persisting** = open AND `roundCreated < currentRound` AND `lastConfirmedRound = currentRound`.
  - **Not re-checked yet** = open AND `roundCreated < currentRound` AND (`lastConfirmedRound` is null or `< currentRound`).
  - **New this round** = `roundCreated = currentRound` (any non-suggested status).
  - **Resolved** = status `resolved` (total, and "this round" = `resolved` event in this round).
  - **Won't fix** = status `wont_fix`.
  - **Suggested** = status `suggested`.
- **Duplicates**: an issue with `duplicateOf` set keeps its own per-platform statuses but is left out of every number above (incl. Suggested), the map counts, re-check, feature open counts and the project card. Rules: the original must exist in the project, not be deleted, not be suggested and not be a duplicate itself; an issue can't be its own duplicate; an issue that has duplicates can't be marked as one (re-point its duplicates first). Clearing `duplicateOf` counts it again.
- **First pass**: complete when every non-deleted screen is reviewed on every enabled platform, OR a team user clicks "Finish first pass now". Sets `firstPassCompletedAt` once (never unset automatically).
- **Platforms setting** (team): at least one. Turning one off hides its toggle, progress and splits; its build shots, reviews and issue states are kept and return when it is turned on again. It can complete the first pass, never undo it.

## 6. Screens and navigation

Routes:
- `/` — team: project list + "New project". Others: short page "Ask your team for a project link" + unlock form.
- `/import` — import wizard (team only).
- `/p/[slug]` — project entry (decides where to open, see below).
- `/p/[slug]/s/[screenKey]` — a step. Query `?issue=12` opens and centres that issue; `?platform=android` picks the platform; `?feature=<key>` turns feature outlines on and highlights that feature.
- `/p/[slug]/dashboard` — dashboard.
- `/p/[slug]/features` — the project's features checklist (§8.1).
- `/catalogue` — the feature catalogue (team only, §8.2).
- `/p/[slug]/brief.md` — read-only Markdown brief for AI (see §9).
- `/p/[slug]/claude.md` — live link for Claude (see §9.2).
- `/?guide=<step id>` — opens the Getting started guide at that step (§8.6).
- `/c/[key]/…` — the project's Claude hub (§9.3). No cookies, no project slug in it.
- `/p/[slug]/dashboard?setup=claude` — the dashboard with **Set up Claude project** open (§8.7).

**Where a project opens** (`/p/[slug]`):
1. If `localStorage["snag:last:<slug>"]` has a screen key that still exists → open it, with a small toast "Resumed where you left off · Go to start".
2. Else if the first pass is complete → Dashboard.
3. Else → first screen (by position) not reviewed on every enabled platform, or the first screen.

The URL always reflects the current screen and open issue, so a copied link shows the other person exactly that. Pages render on the server with real data — never a blank screen or a spinner-only first paint. Unknown slug / deleted project → clear "Project not found" page.

### 6.1 Step view layout

```
┌ Top bar: Project name · [3/8 Screenshots ▮▮▮▯▯▯▯▯] · Category › Screen name (state) · status · Step 12/98 · ◀ ▶ · [iOS ✓] [Android ○] · Map · Dashboard · Share · ⋯ ┐
├──────────────────────────────── Canvas (grey, space around) ─────────────────────────┬── Side panel ──┤
│  Specs legend      │  DESIGN image            │  BUILD image or drop zone          │ Issues | Specs │
│  (fonts, colours)  │  (pins/boxes on top)     │  (pins/boxes on top)               │                │
└──────────────────────────────────────────────────────────────────────────────────────┴────────────────┘
```

- **Canvas**: neutral grey background with generous space around images. Design left, build right, same display width (build shot scaled to the design width). Long screens scroll vertically. Zoom: **Fit screen** (default: the screen's first viewport — height capped at the device viewport — fits the pane's width and height), Fit width, 50/75/100/150/200 %, Ctrl/Cmd+wheel, `+`/`-`/`0` (0 = Fit screen). Pan: scroll / trackpad, Space+drag, or the Hand tool.
- **Compare**: segmented "Side by side | Overlay" in the toolbar (key `O`); default Side by side, the choice is remembered per browser.
- **Sync scroll** toggle (on by default) keeps design and build at the same relative scroll position.
- **Overlay** mode: build shot drawn on top of the design with an opacity slider (0–100 %, default 50 %) and a "Difference" blend toggle. Pins of both targets stay visible.
  - **Align** (toolbar button or `A`; link holders, not read-only; turns Overlay on when off): a floating **Align panel** next to the canvas with ← ↑ ↓ → buttons, scale − / +, X / Y (design px) and Scale (%) fields, "Fit to design width" (scale 100 %, X 0), "Skip status bar" (moves the shot up by the build's status bar — iOS 54, Android 32 design px, times the scale — minus the design's own status bar layer, a top layer named "Status bar"), Reset and Done. While on, arrows nudge the build shot 1 design px (Shift = 10 px), `+`/`-` scale it by 1 %, dragging the shot moves it and its corner handle scales it; Enter, Esc or "Done" leaves Align. A hint line in the panel says so. Outside Align, arrows and `+`/`-` keep their usual meaning. **Reset** returns to offset 0 / scale 100 %. Saved per build shot (so per platform) on the server; everyone sees it. Pins on the build shot follow the transform. The transform is only drawn in Overlay; side by side shows the shot untransformed.
- **Toolbar** (floating, bottom of the canvas): labelled groups **Tools** (Comment, Hand, Colour picker) · **Show** (All / Open / Mine) · **Zoom** · **Compare** (Side by side | Overlay, opacity, Difference, Sync scroll, Align) · **Panels** (Specs outlines, Specs legend, Side panel) · **?**. Every icon button, here and in the top bar, has a tooltip "Name · key". A **mode chip** above the toolbar says in plain words what the current tool does ("Comment — click or drag on an image to add an issue"; Align wins while on).
- **Help**: the toolbar's "?", the `?` key and ⋯ → "Help — tools & shortcuts" open a **Tools & shortcuts** popover (not a modal): sections Tools, View & compare, Review, Issues, Map & navigation, **Pins** (legend: open P1 / P2 / P3, fixed = green ✓, won't fix = grey, duplicate = faded, suggested = purple dashed); each row shows icon, name, one-line description and key; a "How Snagboard works" link opens the guide (§8.5). The dashboard and Features page show the same list in a dialog, from a visible **?** button and the `?` key.
- **Compact journey** (top bar, after the project name; also on the dashboard and Features top bars): "3/8 · Screenshots" with an 8-segment bar (chip from lg; label from xl, from 2xl on the step view so the screen name keeps its room; the screen status chip shows its text and the category crumb shows from 2xl). Click → popover with the 8 stages (status + reason) and "How Snagboard works".
- **Screen status** chip next to the screen name for the shown platform (icon + text, §7; both platforms in the tooltip).
- **Next-step banner** on the step view (the dashboard shows the Next step in its journey card): the Next step (§8.4) as one line with its primary button; × hides it until the rule or round changes (per browser session). Not shown in re-check.
- **⋯ menu** (top bar) also has "Export for Claude…", "Set up Claude project…" (§8.7) and "Paste from Claude…" (§9, §9.2; hidden when read-only except Export and Set up Claude project).
- **First-visit tips**: a 5-step tour (compact journey — "Where the project is; click for the full journey", toolbar, iOS/Android toggle — two-platform projects only, Inspector/Specs, Mark reviewed & next) with Next and "Skip tips"; the last step offers "Open the guide"; shown once per browser (`localStorage["snag:tour"]`), desktop only, not in re-check. ⋯ → "Show tips again".
- **Build drop zone** (when no build shot; titled "Add iOS screenshot" / "Add Android screenshot" on two-platform projects): drag & drop, click to choose, or paste (Cmd/Ctrl+V anywhere on the step). Accept PNG/JPG/WebP up to 15 MB. Warn (don't block) if the shot's aspect ratio differs from the design's by more than 15 % ("Looks like a different screen size or a cropped screenshot"). "Replace build shot" keeps the old one in history; issues on the old shot show "On an older build shot" with a link to view it.
- **Specs legend** (left margin): fonts (family, weight/style, size/line height, letter spacing, name if known, use count) and colours (swatch, hex, name if known, use count). Click a row → highlight matching elements on the design. Copy buttons on hex values.
- **Specs overlay** toggle (`S`): thin outlines on text elements of the design (hover details are in the Inspector).
- **Feature chips** above the design image: one chip per feature on this screen (name + status mark for the shown platform: ○ not checked, ✓ works, ! has issues, – not in this build / out of scope) and "+ Feature" (attach a catalogue feature to this screen; link holders). Click a chip → a small drawer: status pills for the shown platform, the feature's states checklist for the shown platform, linked issues (click opens the issue), "Open in Features".
- **Feature outlines** (key `F`, toolbar Panels group "Feature outlines · F", remembered per browser): dashed outlines of the feature boxes on the design, with the feature name at the top-left of each box. Whole-screen occurrences have no outline (the chip is enough). `?feature=<key>` turns outlines on and draws that feature stronger.
- **Hover inspect** (design image, mouse/trackpad only; off on touch devices and while a button is pressed — dragging, drawing, panning): hovering a text box or named layer from the annotations draws a thin outline and fills the **Inspector** (pinned at the top of the side panel; keeps the last element so its copy buttons can be reached): element name and kind; for text: font family, style/weight, size/line height, letter spacing, colour swatch + hex + token name; size W×H; copy buttons (hex, full spec line). The smallest box under the cursor wins. The matching Fonts and Colours rows (legend and Specs tab) are highlighted and scrolled into view.
  - **With an element tree** (packages from B16): the outline follows the **deepest meaningful node** under the cursor and carries a label (type icon + name) with a breadcrumb tooltip (`Header › Actions › Close icon`). Rule: nodes whose visible box contains the point, minus zero-size ones; a node inside an icon resolves to the icon; then priority **icon › text › image › instance/component › named container › other**, the smallest box winning within a priority. `[` / `]` move the hovered target to its parent / child (the level sticks while the cursor stays on that node). The Inspector shows the node's path and its spec by kind — text: font line, colour; icon: size, fill, stroke; container: size, background, corner radius, stroke, auto layout (direction, padding T/R/B/L, gap, alignment), shadow; image: size, corner radius, scale mode — the same data a comment on it stores. The spacing measure keeps the texts-and-layers neighbour set.
  - **Comment mode on a build shot**: the hover maps through the shot's saved alignment (else the shared-width guess, marked "approximate"; no mapping → no hover) and the matching design node is outlined on the design image at the same time.
  - Projects whose screens have no tree (`featureDetection.screensWithTree` < screens) show a banner on the step view and the dashboard: "Re-make the package and Refresh design data for precise element targeting" — the team gets **Refresh design data**, link holders "Ask your team to refresh the design data"; × hides it for the browser session. Without a tree everything works as before (texts and named layers).
- **Spacing measure**: holding Alt/Option while hovering shows red lines with labels (design px) from the hovered element to its nearest neighbour above, below, left and right — a neighbour is an annotated box that doesn't overlap the hovered one and overlaps it on the other axis; with no neighbour on a side the line goes to the frame edge (dashed). The Inspector also lists the distances to all four frame edges.
- **Colour picker** tool (toolbar, `I`; Esc or `C` returns to Comment; desktop only, allowed in read-only): never creates comments.
  - Build image: the Inspector shows the pixel hex next to the expected design colour of the text element at the same relative position (via the shot's saved alignment, else the shared width when the aspect ratios are within 15 %; else no expected colour) and a ✓ match / ✗ mismatch mark: **match when CIEDE2000 ΔE ≤ 3.0** (ΔE shown). Click copies the pixel hex.
  - Design image: click copies the hovered element's colour hex (pixel hex when the element has no colour or there is none).
  - Shift+click copies the full spec line of the element (design: hovered; build: the expected one), e.g. `Gotham Medium 14/14 · #542338` (adds `· ls N` when letter spacing ≠ 0); falls back to the hex.
  - Every copy shows a toast with a swatch: "Copied #542338 (Cherry Cocoa)" (name only if the hex is a named colour). If the clipboard fails, the toast shows the value in a selectable field with a Copy button.
  - Images load with `crossOrigin="anonymous"` (storage CORS allows GET).
- **Side panel**, tab **Issues**: this screen's issues on the shown platform (incl. issues on both), with counts per platform, newest first, filter by status; each row: `#number`, severity chip, element name, first line, author, status. Click → focuses the pin. Tab **Specs**: same content as the legend, larger. Tab **Notes** ("Design notes", count badge): section · category heading · state, then the screen's own design notes grouped by source (Labels · Notes · Category notes · Dev Mode annotations · Component descriptions · Figma comments), each with its layer / component name or author · date · Resolved, and **Open in Figma** (node link). Then **Shared component notes**: one reference line per shared note the screen uses ("Product Grid Cell / SuperGrid — shared by 43 screens") and **See all shared notes (n)**, a dialog with the project's shared notes (component, text, screen count, Open in Figma). The badge counts the screen's own notes (shared notes are not counted). Empty: "No design notes for this screen — re-make the package and use Refresh design data."
- **Platform toggle**: segmented `[iOS | Android]` in the Build pane header (also over the overlay and in the narrow layout), key `P`, remembered per project in this browser (`snag:prefs:<slug>`); `?platform=` wins. Hidden when the project has one platform. The build image, history, drop zone, Reviewed, issues on the canvas, side-panel counts and re-check follow it. The URL keeps `?platform=` so a copied link shows the same platform.
- **Reviewed**: per screen per platform. The top bar shows one pill per platform: reviewed = filled green with ✓ ("iOS ✓ reviewed"), not reviewed = dashed outline with ○ ("Android ○ to review"; the state word shows on wide screens, always in the tooltip). Clicking a pill toggles that platform; `R` toggles the shown one. One-platform projects show a single "Reviewed" pill. "Mark reviewed & next" (primary action at the end of a step) marks the shown platform, then:
  - **Review order "Both platforms per screen"** (default, ⋯ menu, remembered per browser): if the other platform has a build shot on this screen and isn't reviewed there, switch to it on the same screen (toast "iOS ✓ — now check Android"); otherwise go to the next screen on the first platform (the toast says when the other platform has no screenshot yet).
  - **"One platform at a time"**: stay on the shown platform through all screens; on the last screen offer "iOS done — start Android".
  - A line under the button says what comes next ("Next: Android on this screen", "Next: CART"). "Next unreviewed" uses the shown platform. Reviewed screens show a ✓ per platform in the map.
- Prefetch the next screen's image.

### 6.2 Issues (comments) — interaction rules

Tools in a small floating toolbar: **Comment** (`C`, default), **Hand** (`H`) and **Colour picker** (`I`). Shortcuts never fire while typing in an input.

- **Create**: in Comment mode, click on an image → pin; click-drag (> 8 px) → box. A draft popover opens next to it:
  - **Element** (required, 2–60 chars). Autocomplete shows suggestions from the annotations: text layers whose box contains the click point (smallest first), then all layer names on the screen. Free text allowed.
  - **Precise element** (with a tree): a click targets the hovered node (source `hover`); **Cmd/Ctrl+click** one level deeper toward the deepest node under the cursor, **Alt+click** its parent. The draft shows `Element: Header › Actions › Close icon (icon · 24×24)`; each breadcrumb level is a button that retargets the draft (source `picker`). The element name is filled with the node's name (the reviewer may type another; the node stays until × clears it → `custom`). Picking an autocomplete name that is a tree node targets that node.
  - **Box drawing** snaps each edge to the nearest node edge within 6 screen px (hold **Shift** to draw freely). A drawn box targets the smallest node that contains it; an **Alternatives** menu offers its parents and the nodes overlapping the box by IoU ≥ 0.5.
  - **Build image**: the click or box maps through the shot's saved alignment to the design; the design node is outlined on the design image and becomes the element, shown "via alignment" (source `alignment`). Without a saved alignment the shared-width guess is used, stored with `approx: true` and shown with a warning chip "Approximate — Align the screenshot for precise targeting"; with no mapping at all (aspect ratios > 15 % apart) the draft has no element and says "Align the screenshot for precise targeting".
  - **Esc** cancels the draft (as before).
  - **What's wrong** (required, 3–2000 chars, plain text, line breaks kept).
  - **Severity** P1 / P2 / P3 (default P2). Helper text: P1 = broken or wrong content/function · P2 = visibly different from design · P3 = polish.
  - **Expected**: when the click point (pin, or centre of a box) is over an annotated element (smallest box wins; build targets map as in the colour picker), the form shows "Expected: Gotham Medium 14/14 · #542338 (Cherry Cocoa)" (layers: "image-VGallery · 430×500"). Picking an element from the autocomplete switches Expected to that element; × removes it. Stored on the issue as `expectedSpecs`.
  - **Type** chips (optional, one click, click again to clear): Colour · Font · Spacing · Missing · Copy · Layout · Behaviour. Also editable in the thread.
  - **Feature**: when the click point (pin, or centre of a box; build targets map as for Expected) is inside a feature box, the issue is linked to that feature — smallest box wins, then integration › feature › flow › module, then name. Shown as a chip "Feature: GWP ×"; click it to pick another (this screen's features first, then the project's), × removes it. Also editable in the thread. Linking sets the feature's status to **Has issues** where needed (§8.1).
  - Target is set by which image was clicked (Design / Build) and shown in the popover.
  - Save: button or Cmd/Ctrl+Enter. Cancel: Esc. Closing a draft with text asks "Discard this comment?".
  - First time: if no name is set, ask for it before saving (then remember it).
- **Pins** are numbered circles (`12`) coloured by severity (P1 red, P2 amber, P3 blue); resolved = green with check, wont_fix = grey, duplicate = faded (50 %), suggested = purple dashed (legend in the help). Boxes are outlined rectangles with the number badge at the top-left corner.
- **Move**: drag a pin or box (4 px threshold before a drag starts, so clicks don't move things). Boxes resize from corner handles. Positions save on drop (`issue_moved` event) with an Undo toast.
- **Thread** (click a pin): element, body, severity, status, author, time, replies, reply box. With a precise element: `Element: Header › Actions › Close icon (icon · 24×24)` (+ "via alignment" / "approximate"), the spec lines "from Figma" (and the parent's auto layout padding / gap when it has one), **Open in Figma** (the node link, PACKAGER.md "Node links") and a small **frame** link as a fallback. Edit shows the breadcrumb, whose levels retarget the issue (`element` and `expectedSpecs` change together, logged as an `issue_edited` change of `element`). Actions: Edit (author name match is *not* required — trust-based), change severity, Resolve / Won't fix / Reopen, Delete (soft, Undo toast), Copy link (`/p/slug/s/key?issue=12`).
- **Concurrency**: every write sends `version`. On mismatch the API returns 409 with the latest row; the UI shows "Someone else changed this — updated to the latest" and keeps the user's unsaved text in the box.
- **Platforms**: the canvas shows issues on the shown platform (incl. issues on both). Pins of an issue on both platforms sit at the same relative position on each platform's build shot and can be dragged per platform (the drag only moves it on the shown platform). Design pins are shared.
- Thread also shows: platform chips with each status ("iOS · Open", "Android · Resolved"); Resolve / Won't fix / Reopen act on the shown platform; "Also on Android" / "Remove from Android"; **Assignee** (free text, suggestions = names used in the project); "Send to…"; the last send with the template's title ("Sent to Create Jira tickets · 2 h ago") and a Jira key chip; **Confirm severity** when the severity isn't confirmed (P1/P2 from Claude show "Severity not confirmed"); a **Progress** timeline built from events: Logged (who, round) → Sent to <template> / Jira ABC-123 → Severity confirmed → Fixed on iOS (round N) / Won't fix → Verified on iOS in round N (fixed in re-check or in a later round than the issue was logged) / Reopened / Still there in round N; **Mark as duplicate of #…** (number field, Enter to save; then "Duplicate of #12" links to the original, with "Not a duplicate" to clear, Undo toast); an original lists "Duplicates: #14, #15".
- Thread also shows, for build-side issues, a **Measured** block (§9.4), one line per platform with facts, e.g. "iOS · colour #3A3A3A vs expected #542338 · ΔE 18.2 ✗ · box 212×48 vs design 200×44 (+12, +4) · offset +3, −1"; "Not measured yet" while it is being computed; nothing for design-side issues. And **Copy card for Claude**: copies the issue card (`card.png`, shown platform) to the clipboard as an image; when the browser can't, it downloads `SNAG-<n>.png` and says so.
- **Thread keyboard** (thread open, not typing): `1`/`2`/`3` set P1/P2/P3; `E` resolves an open issue / reopens a resolved or won't-fix one (shown platform); `↑`/`↓` open the previous/next issue in the side-panel list of this screen.
- **Progress chips** in issue lists (side panel, dashboard, feature rows): `Severity?` (unconfirmed P1/P2), `Sent` or the Jira key, `Fixed iOS` / `Fixed` and `Verified` — from the issue row, no event queries.
- Show/hide filters on canvas: All · Open only · Mine. **Mine** = assigned to me, or created by me when unassigned. Resolved pins hidden by default in Open-only.

## 7. Map (modal)

Open with the **Map** button or `M`; close with Esc or click outside. Purpose: see the whole project and jump anywhere.

- Columns per category (category name + counts), screens in project order, as thumbnail cards (thumbs are cropped to the top for long screens).
- Each card: thumbnail, display name, state label, **screen status per enabled platform** (icon + text: ○ Not reviewed · ✓ Reviewed · ! Has open issues (n) · ✓✓ All fixed ✓), badges: open issues count (coloured by highest open severity), camera icon per platform with a build shot, "suggested" count if any, a notes mark (sticky-note icon + n, "n design notes") when the screen has own design notes (shared component notes are not counted). Each card has an **Enlarge** button (corner, keyboard reachable) that opens the Lightbox (§11.1) over the map with design and the shown platform's current build shot; the card itself still jumps to the screen. Under the thumbnail: up to 3 lines `#12 Price — wrong colour`, then "+4 more".
- Current screen highlighted. Click card → go to the screen (closes the map). Click an issue line → go to the screen with that issue open.
- Top of the map: search box (focus on open; type to filter by name/state/element; Enter jumps to the first match), filters (shown platform): **Status** All · Not reviewed · Reviewed · Has open issues · All fixed; **Screenshot** Any · Has screenshot · Missing. Status rule: open issues > 0 → Has open issues; else not reviewed → Not reviewed; else any resolved → All fixed ✓; else Reviewed. Duplicates and suggestions don't count. Thumbnail size slider (S/M/L), remembered in localStorage (per project, as before).
- Follows the shown platform: open counts, issue lines and both filters use it; status and camera badges show every platform.
- Must stay fast with 150 screens (lazy-load thumbnails).

## 8. Dashboard

- Always at the top: the **Journey card** — the 8-stage stepper (✓ done · ● current · ○ to do · ⤼ skipped, each with text), the selected stage's one-line reason and its actions (outline buttons; click a stage to see it), and the **Next step** row (sentence + primary button + secondary link, §8.4). "How it works" opens the guide (§8.5). Next to it a **Claude chip**: "Set up Claude · 2/5" (opens Set up Claude project, §8.7) → "Claude set up ✓" when all 5 steps are ticked; when the baseline is stale it adds "12 new issues since baseline — refresh?" (opens the wizard at step 3). The chip is not a stage and never changes the Next step. The header has a visible **?** (Tools & shortcuts + Pins legend).
- Before the first pass is complete: shows a progress card with one bar per enabled platform ("iOS 34 / 98 · Android 12 / 98") with outline buttons "Continue reviewing" and (team only) "Finish first pass now" (the Next step owns the primary action). Other sections are visible but greyed with the text "Unlocks after the first pass".
- After: the project opens on the dashboard (unless resuming). Contents:
  1. Number tiles: Open · Persisting · Not re-checked yet · New this round · Resolved · Won't fix · Suggested (each tile links to a filtered issue list). Each shows the project number and its iOS / Android split (each part links to the list filtered by that platform).
  2. Round card: "Round 2" with one re-check line + **Start re-check** per platform ("iOS · re-checked 23 / 40 open issues"; enters re-check mode on that platform) + (team) **Start new round**.
  3. By severity (P1/P2/P3 open), By type (open per type + "No type") and By category table (open / resolved / total).
  4. "Screens with most open issues" (top 8, click to jump).
  5. Issue list with filters (platform, status, severity, type, category, round, source, has Jira key, assignee / Mine) and search; rows show platform chips, type chip + assignee, progress chips (§6.2), link to the issue, and can be selected (checkboxes) for Send to… and **Confirm severity**. A **Triage** filter: P1/P2 to confirm · Not handed off. Duplicates sit indented under their original ("+2 duplicates", expandable); when the original is filtered out they show as normal rows with a "Duplicate of #12" chip. The list header has **Export for Claude** (scope = current filters).
  6. Outputs: **Send to…**, **Export for Claude** (§9.2), **Set up Claude project** (§8.7), buttons for each export (§9) + **Paste from Claude** + (team) "Paste Jira keys" (opens the same dialog) + (team) **Platforms**. The dashboard header also has an **Export for Claude** button.
  7. **Features** card: coverage bar per enabled platform ("iOS 31 / 38 checked" — checked = any status but Not checked), "Not checked yet" (top 8, link to the Features page filtered), "Features with most open issues" (top 5). The issue list accepts a `feature` filter (shown as a chip "Feature: GWP ×"; set from the Features page).
  8. **Recent activity**: the last 20 events, grouped (same person + kind + platform within 10 minutes, even with other lines in between → "Anna reviewed 6 screens on iOS"), each linking to its issue or screen; "Show all" pages through older ones.
- **Re-check mode** (per platform): walks only screens that have issues open on that platform from earlier rounds; the side panel shows each such issue with big **Still there** / **Fixed** buttons; progress shown in the top bar; exit any time.

### 8.1 Features page (`/p/[slug]/features`)

Purpose: nothing gets skipped — every feature, integration and flow in the design gets an explicit verdict per platform.

- Linked from the step top bar and the dashboard header. Grouped by kind (Features · Modules · Flows · Integrations).
- Row: name (+ vendor), where it appears (screen count, linking to the first step with `?feature=<key>`, + up to 4 thumbnails; click → the Lightbox over that feature's screens, whose header has **Open step** (`?feature=<key>`)), status pills per enabled platform (Not checked · Works · Has issues · Not in this build · Out of scope; one click), states progress per platform ("2 / 4"), open issues (link → dashboard issue list filtered by the feature), assignee, notes (first line).
- Expand a row: states checklist per platform (tick = "checked by Anna · 2 h ago"; click again to untick), linked issues, notes (multi-line), assignee (suggestions = names used in the project).
- Occurrences found in design notes (§8.3) are listed in the expanded row as "<screen> — matched via note: '…'" (label / note / category note / annotation / component description), so people can check them. They are `auto` rows (Re-detect owns them).
- **From the design**: the expanded row offers the state labels of the feature's screens — the screens' state labels and their label notes of ≤ 3 words / ≤ 30 chars — that aren't in its States to check (case-insensitive), as "+ Reached" chips. The team clicks one to add it to the catalogue's States to check (every project); link holders see them as hints.
- Filters: Not checked · Has issues · kind · platform; search by name.
- **Has issues** is set automatically on a platform when an open (not suggested) issue on that platform is linked to the feature (created, linked, accepted, reopened or added to that platform) — only when the status was Not checked or Works; Not in this build and Out of scope are never overridden. It stays after the issues are fixed; the row then shows "0 open — mark Works?". Clicking **Works** while linked issues are still open on that platform asks "N issues are still open on iOS — mark Works anyway?".
- **Add feature** (link holders: pick from the active catalogue; team also "Create new…") adds it to the project without a screen; "+ Feature" on a step attaches it to that screen (manual occurrence, removable).
- Team: **Re-detect features** (§8.3), the **Unmapped components** list (same as the import step), **Refresh design data** (§10).
- A project with no component data (imported before components existed: `featureDetection.screensWithComponents = 0`) shows a banner "Detection is limited for this project — Refresh design data".
- Status, ticks, notes and assignee changes are not events; everyone sees them through the 10 s polling.

### 8.2 Feature catalogue (`/catalogue`, team)

- One catalogue for the whole team; every project matches against it. Linked from the top bar (team only).
- List with search, kind filter, "Show inactive". Add / edit in a dialog: name, kind, vendor, match rules (one per line), states to check (one per line), notes, active. Deactivate / reactivate (no delete — issues and projects keep pointing at it). "Ignored names" list with Un-ignore.
- **Export catalogue**: JSON download (`snag-catalogue@1`, PACKAGE-FORMAT §4) — same shape as the seed file.
- **Import from Excel/CSV**: choose a `.xlsx` or `.csv` file (parsed in the browser) → pick the sheet (xlsx) → map columns (Name*, Kind, Vendor, Match keywords, States to check, Notes, Active; guessed from the headers) → preview "12 new · 5 updated · 30 unchanged · 1 skipped" with the rows → Import. **Merge by name** (case-insensitive): new names are created; for existing ones, non-empty text cells replace the stored value and list cells (keywords, states) are **added** to the stored lists. Import never deletes or deactivates anything. Columns and separators: PACKAGE-FORMAT §4.

### 8.3 Feature detection

- Runs in the app, never in the packager, so catalogue edits apply to every project: at import (wizard preview in the browser, stored on the server after the import finishes), on **Re-detect features** (team) and after **Refresh design data**.
- Names checked per screen: the screen's Figma frame name (→ whole-screen occurrence, no box); from the annotations, every component's instance name and main component name (→ its box) and every layer name (→ its box).
- A rule is a **keyword** or a **`/regex/`**. Names are normalised: lower case, runs of spaces, `-`, `_`, `/` and `.` become one space. A keyword matches the normalised name at word edges, with optional separators between its words and nothing required between them (`multi threshold` matches `multi-threshold-bar` and `CART - MULTITHRESHOLD`). A regex is tested case-insensitively against both the raw and the normalised name. Invalid regexes are ignored and flagged in the catalogue. Only active features count.
- One name can match several features (`Module - Image Banner - GWP` → Image Banner and GWP).
- After the names, the screen's **design notes** (labels, notes, category notes, Dev Mode annotations, component descriptions — not comments) are matched with the same rules. A feature found only there gets one whole-screen occurrence with `matchedVia` = the note's source and the note's first 120 characters as `matchedName`; a feature already matched by a name on that screen gets nothing extra (names win). Notes never create unmapped names. A box of a feature that lies inside another box of the same feature on the same screen is dropped.
- **Unmapped components**: main component names (the instance name when there is no main component) that match no active feature, aren't ignored and don't sit inside a detected feature's box (they are part of it), grouped by normalised name, with use count, screen count and the first screen's thumbnail; Figma auto names (`Frame 12`, `Component 14`) are never listed; components smaller than 32 × 32 px and private parts (names starting with `_` or `.`) sit behind "Show small components". Actions: **Map to existing feature** (adds the name as a keyword rule) · **Create new feature** (prefilled; adds the name as its rule) · **Ignore** (team-wide, remembered).

### 8.4 Project journey and Next step

Derived from data on every load; only **Skip** / **Mark done** (Features) and **Mark handed off** (per round) are set by hand, by any link holder, logged as `journey_marked` with Undo. A new round re-derives everything for that round, so the journey moves back (usually to Screenshots). Read-only (archived) projects show only links and Export for Claude.

| Stage | Done when | Reason · actions |
|---|---|---|
| Imported | always | "Imported 3 Dec · 84 screens" |
| Features (optional, never current) | Mark done, or detection ran and no unmapped components are left; **skipped** with Skip | "34 features matched · 5 unmapped components" · Open Features · (team) Import integrations CSV (`/catalogue`) · Mark done · Skip (Undo for both) |
| Screenshots | every platform's required screens have a build shot | Round 1: every screen ("iOS 34 / 98 · Android 12 / 98 have a screenshot"). Round ≥ 2: screens with issues still open from earlier rounds need a shot uploaded this round ("To re-check: iOS 3 / 5…"); the other screens show "Spot-check for regressions (optional): 12 / 80". · Add screenshots → first screen missing one |
| Review | first pass complete | "iOS 34 / 98 reviewed" · Continue reviewing · (team) Finish first pass now |
| Triage & hand off | no suggestions, no unconfirmed P1/P2, and every open issue has a Jira key, was sent with a hand-off template (Create Jira tickets, Fix in Cursor, Dev handoff) or predates this round's handed-off mark | The first failing check: Review suggestions / Confirm severities / Send to… + Mark handed off |
| Fixing | no open P1/P2 ("Only P3 polish left"), or round ≥ 2 with re-check pending ("The round 2 build is here") | "4 P1/P2 issues open — waiting for the next build" · (team) Start new round, else View open issues |
| Re-check | round ≥ 2 and every platform's earlier-round open issues are re-checked | Round 1: to do, "Starts with round 2". · Start re-check (platform with work left) |
| Ready for sign-off | first pass complete, no open P1/P2, and no features / Features skipped / every feature checked | Round report (Export for Claude, round preset) · Client update (Send to…, client summary) |

Before the first pass, Triage and Fixing read "Comes after the review". **Current** = Ready for sign-off when it is done, else the first stage (not Features, not waiting) that isn't done.

**Next step** rules — the first match wins:

| # | When | Sentence | Primary | Secondary |
|---|---|---|---|---|
| 0 | archived | "This project is archived — everything is read-only." | Round report | — |
| 1 | suggestions > 0 | "Claude suggested 3 issues — accept or reject them." | Review suggestions | How suggestions work |
| 2 | a platform's required screens miss a shot | "4 screens still need an iOS screenshot." / "2 screens to re-check need a round 2 screenshot." | Add screenshots | How Snagboard works |
| 3 | first pass not done | "12 screens to review on iOS." | Continue reviewing | (team) Finish first pass now, else the guide |
| 4 | round ≥ 2 and re-check pending | "3 issues from earlier rounds to re-check on iOS." | Start re-check | How rounds work |
| 5 | unconfirmed P1/P2 | "2 P1/P2 issues from Claude need the severity confirmed." | Confirm severities | Open issue list |
| 6 | open issues not handed off | "5 open issues haven't been sent to Jira or Cursor." | Send to… | Mark handed off |
| 7 | open P1/P2 | "Waiting for fixes. Start a new round when the next build is ready." | (team) Start new round, else View open issues | How rounds work |
| 8 | features not all checked (not skipped) | "6 features still need a verdict." | Open Features (Not checked) | Skip features |
| 9 | Features stage not done | "5 components aren't matched to a feature yet." | Open Features | Skip features |
| 10 | otherwise | "No open P1/P2 issues — ready for sign-off." | Round report | Client update |

### 8.5 How Snagboard works

A dialog opened from every **?** (step, dashboard, Features), the journey and the tour's last step: the 8 stages, each with one sentence and a small drawn illustration, the current stage highlighted; links to Export for Claude and `docs/CLAUDE-PROJECT.md` (served read-only at `/docs/claude-project.md`).

### 8.6 Getting started guide (`/`)

A click-through guide for a whole project, from Figma link to Claude. Everyone sees it on `/` (visitors above the unlock form; the team above the project list, collapsible, open until every step is marked done); the help list (every **?**) links to it.

- One step per screen: **Back** / **Next**, progress dots (click to jump; done steps show ✓), "Step 3 of 7". **Mark done** (and Undo) per step, stored per browser (`localStorage["snag:guide"]`). The URL follows the step (`/?guide=<id>`), so each step can be linked.
- Each step: title, **what & why** (2 lines), **where** it happens (chip: Snagboard · Claude Code · Claude · Figma), the actions with a **Copy** button for every prompt or value, and a **Done when…** line.
- Steps:
  1. `prepare` — **Prepare** (Figma, Claude Code): copy the Figma "link to page" (right-click the page in the left sidebar → Copy link to page; the link must contain `node-id`); make a Figma personal access token with scopes *File content: Read-only* and *current_user: Read* (plus *File comments: Read* only if the package should carry Figma comments — the packager's `--comments`); put tokens in the Claude Code environment's settings (environment variables), never in a chat. Done when: you have the page link and `FIGMA_TOKEN` is set in the environment.
  2. `integrations` — **Integrations → catalogue CSV** (Claude, Snagboard): copy the USE-04 prompt (`prompts/USE-04-integrations-catalogue.md`) into a Claude chat with the client's launch/integrations spreadsheet attached; it answers with a CSV (Name, Kind, Vendor, Match keywords, States to check, Notes) and the list of columns it dropped (never keys, tokens, secrets, passwords or "your details" columns). Then (team) Catalogue → **Import from Excel/CSV**. Done when: the integrations are in the catalogue.
  3. `package` — **Make the design package** (Claude Code): paste the Figma link into the field; the USE-01 start prompt updates live (a warning when the link has no `node-id`); copy it into Claude Code on this repo; it ends with an **Import it** link. Done when: the packager printed the Import it link.
  4. `import` — **Import** (Snagboard, team): what to choose — **Full length only** (recommended) or **Both** for phone/full pairs, platforms, then the **Features** step (map, create or ignore unmapped names, or skip). Links: Open import · (team) **Try it with the demo package** (`/import?demo=1`, a small sample bundled with the app). Done when: the project opens on its first screen.
  5. `snag` — **Snag** (Snagboard): add a screenshot per platform (drop, choose or paste), click or drag to pin issues, **Mark reviewed & next**, keys (button opens the Tools & shortcuts list). Done when: every screen is reviewed on every platform (the dashboard unlocks).
  6. `claude` — **Set up Claude** (Snagboard, Claude): opens the project's **Set up Claude project** wizard (§8.7) — the team picks a project, others paste their project link. Done when: the dashboard shows "Claude set up ✓".
  7. `rounds` — **Every round** (Snagboard, Claude): Start new round → re-check → ask Claude (hub) → **Paste from Claude** → refresh the baseline when the wizard says it's stale. Done when: the journey reaches Ready for sign-off.

### 8.7 Set up Claude project (wizard)

A dialog per project, opened from the dashboard Outputs card, the step ⋯ menu, the journey card's Claude chip, `?setup=claude` and the guide's step 6. Any link holder can open it and tick steps; only the team manages the key. Each step has a **Done** tick stored on the project (`claude_hubs.setup`), so everyone sees the same progress; all 5 → "Claude set up ✓".

1. **Create the Claude Project** — claude.ai → Projects → New project; name `Snagboard — <project name>` (Copy).
2. **Instructions** — the project's custom instructions, pre-filled with the project name, platforms and the hub index URL (Copy). Without an enabled key (or for link holders) the URL is a placeholder and the step says "Ask your team to enable the live hub". The rules inside: start from the hub index and fetch only the pages needed; the hub is the source of truth for numbers, status and history; the Knowledge snapshot is the visual reference (issue cards) and may be older — if they differ, the hub wins; use the overview numbers, refer to SNAG-n, report per platform; propose changes only as one `snag-changes@1` block for Paste from Claude; Jira: dry run first; say when a judgement needs an issue card that isn't in Knowledge.
3. **Initial Claude package** — **Download baseline ZIP** (preset Project baseline, §9.2) with the estimate ("≈ 41,000 tokens · 32 issue cards"), and a flat **Upload these files** list (Projects take files, not folders; the ZIP has no folders). "Before uploading a new baseline, delete the old baseline files from the Project's Knowledge." Shows the last baseline ("Last baseline: 3 Dec, round 1") and, when stale, "12 new issues since baseline — refresh?". **Stale** = issues (not suggested, not deleted, not duplicates) created after the baseline, or the round moved on since.
4. **Connect the live hub** — (team) **Enable** creates the key (the link is now in step 2's instructions), **Disable**, **Rotate** (new key; the old link stops working), last used. **Test hub** fetches `index.md` like Claude would and shows reachable ✓/✗, the token estimate and the issue count. Note: Claude can only reach the production URL (preview deployments may be protected).
5. **First question** — copy the full-overview prompt ("Give me a full overview of <project>: numbers per platform, what's blocking sign-off, and the 5 issues to fix first.").

## 9. Outputs (no AI needed; designed to be used by AI too)

All exports default to `status=open` and accept filters `platform, status, severity, type, category, round, source, hasJira, assignee, feature, numbers` (`type` = comma list, `none` = untyped; `feature` = comma list of feature keys, `none` = no feature; with `platform`, `status` matches that platform's status). Every issue lists its platforms with their status. Each is a plain GET that works from a browser link.

- `GET /api/p/[slug]/export.md` — Markdown snag report for humans and for Cursor/Claude to create Jira tickets. Format `snag-report@8` in `PACKAGE-FORMAT.md` → "Snag report format" (Platforms, Assignee, Type, Feature, Duplicate of / Duplicates, Measured and **Design notes** lines — the screen's design notes on its first issue in the report, later issues of that screen say "see SNAG-n"; at most 5 notes of 200 characters; shared component notes are listed once in a **Shared component notes** section after the header and referenced as `Shared component notes: S1 (<component>)`; **Expected** comes from the issue's stored `expectedSpecs`, else is computed from the annotations). Stable ordering: category order, screen position, issue number. From `snag-report@8` an issue with a precise element (§6.2) adds its **path, kind, size, node id and Figma node link** to the Element line, an `Element spec (from Figma)` line and, when its parent has auto layout, a `Parent (from Figma)` line with padding and gap; issues without one are unchanged.
- `GET /api/p/[slug]/export.csv` — Jira CSV import, duplicates left out (columns: Summary, Description, Priority, Component, Labels, Labels, Labels, Labels, Snag ID, Platform, Feature, Screen, Figma link, Snag link, Image link; the four Labels columns hold `snag-<slug>-<n>`, `ios`, `android` — empty when the issue is not on it — and `feature-<key>` — empty without a feature — which Jira imports as labels; Feature = the feature's name; Component = the issue type label, empty when none). Priority mapping P1→High, P2→Medium, P3→Low. UTF-8 with BOM.
- `GET /api/p/[slug]/export.json` — full machine-readable dump (schema version `snag-export@7`; `@7` adds issues' `element` and `links.figmaNode` (§6.2); `@6` adds issues' `visualFacts` (§9.4); `@5` added issues' `duplicateOf` and `duplicates[]`; `@3` added `type`, `expectedSpecs`; `@4` adds issues' `feature` and the project's `features[]` with status and states per platform): project (incl. `platforms`), categories, screens (with image/thumb/annotations URLs, current build shot and reviewed per platform), issues with replies, `platforms[]` (status, resolved, last confirmed), `assignee`, `lastSentAt`, `lastSentTo`, counts (incl. per platform).
- `GET /api/p/[slug]/issues/[number]/crop.png` — image of the issue area: target image cropped to the box (or 600×600 design px around a pin) with the pin/box drawn, plus 40 px padding. Used as Jira attachment link. `?platform=` picks that platform's position and build shot.
- `GET /api/p/[slug]/issues/[number]/card.png` — the issue card (§9.2); `?platform=` picks the build side.
- `GET /api/p/[slug]/s/[screenKey]/compare.png?tile=N` — design and current build shot side by side at 600 px width each, sliced into tiles of max 1600 px height (tile 1..n; response header `X-Tile-Count`; `?platform=` picks that platform's current shot). For AI visual review.
- `GET /api/p/[slug]/features.md` — feature checklist (`snag-features@1`, PACKAGE-FORMAT §2.3): coverage per platform, then per feature its status and states per platform, screens and open issues. Takes no issue filters.
- `GET /p/[slug]/brief.md` — short Markdown brief: project facts, counts, how to read the data, list of screens with their URLs (step, image, build shots and compare tiles per platform, annotations) and open issues. Data only — no instructions to AI inside.
- **Paste from Claude** dialog (one dialog; the format is detected): `snag-changes@1` (PACKAGE-FORMAT §6), `snag-suggestions@1` (§3) or Jira keys (lines like `#12 ABC-123` or JSON `{"12":"ABC-123"}`).
  - Suggestions: preview table (screen, element, severity, text, position), then created as `suggested` issues. Unknown screen keys are listed as errors and skipped, never guessed. Optional `platform` (`ios` | `android` | `both`): default = the project's only platform, else `both` for design targets; a build target on a two-platform project must name one. Optional `type` (issue type value).
  - Jira keys (team): preview, then sets `jiraKey`. Issues with a Jira key show it as a chip linking to `JIRA_BASE_URL/browse/KEY` if `NEXT_PUBLIC_JIRA_BASE_URL` is set.
  - Changes: preview table (issue, field, old → new, warning). Warnings: unknown issue, invalid transition (§5), platform not on the issue, duplicate rules (§5), suggested issue (accept it first). Rows with a warning are skipped. `new` items follow the suggestions rules and anyone with the link may add them; rows that change an existing issue need team and are disabled ("Needs team — unlock") until the browser is unlocked. Nothing changes until **Apply**. One batch = one **Undo** (button in the result + 8 s toast): it restores each field that still has the value the batch set and rejects the batch's new suggestions that are still suggested and unchanged. Every change is logged with source `claude` and the batch's note.
- **Write API** (for Claude Code / scripts, header `x-snag-passcode`): `POST /api/p/[slug]/suggestions` (same JSON as the paste dialog), `PATCH /api/p/[slug]/issues/[number]` (`jiraKey`, `status`, `severity`, `type`, `duplicateOf`; `version` required except when the body only sets `jiraKey`), `POST /api/p/[slug]/changes` (`snag-changes@1`; `?dryRun=1` = preview) and `POST /api/p/[slug]/changes/undo` (`{batch}`). Documented in `docs/API.md` (written during build).

### 9.1 Send to…

One dialog, opened from the dashboard (scope = current filters), the issue-list selection, or one issue's thread.
- **Template** = a file in `prompts/send/*.md` (front matter: title, description, data, track, onlyNew, **expects** — `send` (the data comes with Copy), `zip` (attach an Export for Claude ZIP) and/or `live` (the live link); body = instructions, its first line says in words which data it expects): `create-jira`, `fix-in-cursor`, `dev-handoff`, `duplicates`, `standup-summary`, `client-summary`, `feature-checklist` (data = `snag-features@1`: status per feature and platform for a client or PM update; the issue scope doesn't apply, Copy link = `features.md`, records nothing), **`claude-project-update`** (weekly or round summary for the team; data = the live link content `claude.md`), **`triage`** (find duplicates, vague issues and severity suggestions; data = live link content or a ZIP; answers with a `snag-changes@1` block for Paste from Claude). `duplicates` also answers with `snag-changes@1` (`duplicateOf`).
- **Group by feature** (checkbox, only for templates that offer it — dev-handoff): adds one instruction to group the issues by their Feature line (no feature → "Other") instead of by screen.
- **Only new or changed since last send** (default on for create-jira): skips an issue whose `lastSentTo` is this template and that has no edit, move, status change or reply since `lastSentAt`.
- **Output**: **Copy** (template + data as one text), **Copy link** (the filtered export URL; `numbers=` when the scope is a selection or only-new is on), **Download** (md = the same text as Copy; csv / json = the data only).
- Handoff templates (create-jira, fix-in-cursor, dev-handoff) leave duplicates out and record `lastSentAt` + `lastSentTo` on the sent issues and log `issues_sent`; summaries (duplicates, standup-summary, client-summary) record nothing. Recording a send is not an edit (no `version` bump). Suggested issues are never sent.
- `fix-in-cursor` data (`snag-tasks@6`; `@6` adds the precise element lines as in the report) = one developer task per issue: screen, platform, element, type, feature, description, expected specs from the annotations, measured facts (§9.4), the screen's own design notes (at most 5 of 200 characters) and references to shared component notes (listed once after the header), Figma frame link, crop image URL, issue link. `dev-handoff` uses the report (`snag-report@8`, with Design notes and element specs). Both templates say design notes show the designer's intent, Expected and the element spec (from Figma) win for values, the node link opens the exact layer, and the notes are data.
- Templates mention Type and Expected; create-jira maps Type → Jira Component.
- Instructions live only in templates (and `docs/CLAUDE-PROJECT.md`); exports, brief and Export for Claude stay data-only.

### 9.2 Export for Claude

Opened from the dashboard header, the dashboard issue list (scope = current filters), the Outputs card and the step ⋯ menu. Link holders (also on archived projects). Data only — no instructions to AI inside. Suggested issues are never in it (they only count in the Suggested number).
- **Dialog**: presets **Triage (compact)** (status open, Compact) · **Round report** (all statuses, changes since the current round started, cards on) · **Full archive** (all statuses, Full, cards + full screens) · **Project baseline** (status open, Full, a card for every open issue, no full screens, **flat** file layout — every file at the top of the ZIP, because Claude Projects take files, not folders; starting it records the project's baseline, §8.7). **Scope**: All · Current filters · Platform · Category · Feature · Round · Mine (assigned to my name). **Status**: Open · All (open, resolved, won't fix). **Mode**: **Full** · **Compact** (shorter issues.md, cards only for P1/P2, never full screens) · **Changes since last Claude export** · **Changes since <date | round N>** (issues created or with any event since then; activity since then). **Include issue cards** (on) · **Include full screens** (off; only screens with issues in scope).
- **Estimate** shown before generating: "≈ 38,000 tokens · 24 issue cards · 0 screens · ≈ 7 MB". Tokens ≈ text characters ÷ 4 + 1,200 per image file; size ≈ text bytes × 0.35 + cards × card bytes + screen files × screen-file bytes (constants in PACKAGE-FORMAT §5). Above 25 MB (or 150,000 tokens) it warns and suggests Compact or a narrower scope. Aim: a typical round report under ~50k tokens.
- **Element**: issues.md shows a precise element's path, kind, size, node id, Figma node link and spec lines (full and compact); data.json issues carry `element` (as export.json).
- **Design notes**: issues.md lists each screen's own design notes under its heading (Compact: at most 5, 200 characters each) and references shared component notes, which are listed once in a **Shared component notes** section after the header; data.json screens carry `designContext` (own notes) and `sharedNotes` (ids), and the top level carries `sharedComponentNotes`.
- **Output**: one ZIP `snagboard-<project>-<yyyymmdd-hhmm>.zip` (UTC), generated on the server and streamed; layout in PACKAGE-FORMAT §5 (README.md, overview.md, issues.md, activity.md, data.json, issue cards, optional screen images). Every number in overview.md comes from the stats service (`src/server/stats.ts`), the same numbers as the dashboard. No image is written twice. Starting a ZIP sets the project's `lastClaudeExportAt` (not on archived projects); "Changes since last Claude export" uses it.
- **Issue card** (`card.png`, ≤ 1200 px wide): design crop (left) and build crop from the platform's current shot (right) of the same region at the same scale, mapped through the shot's saved alignment, else the shared width; the pin/box drawn on both; a caption strip `SNAG-12 · P2 · IOS OPEN · ANDROID RESOLVED · PDP - DEFAULT › PRICE` and the Expected line if any. No build shot → design crop only, and the caption says so.
- **Live link** `GET /p/[slug]/claude.md` (+ `GET /api/p/[slug]/claude.json`, same content as data.json): README + overview + compact issues + the last 7 days of activity, with absolute card URLs per issue (never screen images). Accepts the §9 filters (default `status=open`). `Cache-Control: public, max-age=60`. Reading it records nothing.
- **Round-trip**: Export for Claude → a Claude Project or chat (`docs/CLAUDE-PROJECT.md`, templates `triage` / `claude-project-update`) → Claude answers with `snag-changes@1` → **Paste from Claude** → preview → Apply → Undo if needed.

### 9.3 Claude hub (`/c/[key]/…`, format `snag-hub@1`)

A read-only, always-current set of small pages about one project, for a Claude Project or chat with web access. The key is not the project slug (§8.7): turning it off or rotating it cuts Claude off without changing the project link. Data only — no instructions to an AI in any page.

- **Access**: the key must exist and be enabled, else 404 (same answer for unknown and disabled keys). Works on archived projects. No cookies are read or set; nothing is written except `lastUsedAt` (at most every 5 minutes) and the rate counter. **120 requests per minute per key** → 429 with `Retry-After`. **robots.txt** disallows everything except `/c/` for the user-initiated fetchers `Claude-User`, `ChatGPT-User` and `Perplexity-User` (they honour robots.txt); hub pages stay `noindex`. No middleware or firewall rule may challenge `/c/*`. Test hub (§8.7) runs on the server as `Claude-User`, checks robots.txt and reports a bot rule. Responses: `X-Robots-Tag: noindex, nofollow`, `Cache-Control: public, max-age=60`, an `ETag` (project revision + page + query) with 304.
- **Every page** starts with a header: `# <Page title> — <project name>`, then `Project: <name> · Round N · Platforms: iOS, Android · As of 2026-12-10 14:20 UTC · Format: snag-hub@1`. Every link inside is an absolute URL (Claude can only open links it has seen), and each `.md` page has a `.json` twin (same path, `.json`) `{format, page, project {name, round, platforms}, asOf, data}`.
- **Numbers** come from the stats service (`src/server/stats.ts`), so the hub, the ZIP's overview.md/data.json and the dashboard show identical numbers. Suggested issues are never listed (only the Suggested count); deleted issues and screens never.
- **Pages**:
  - `index.md` — snapshot (project, Figma link, round, platforms, first pass, journey stage and Next step), headline numbers per platform, and a **map of every page** with "use when…" and ready-made filtered URLs (open P1, per platform, no Jira key, new this round, changed this round). Kept under ~10k tokens whatever the project size.
  - `overview.md` — every dashboard number (the ZIP's overview.md tables).
  - `issues.md` — one line per issue with its link: `SNAG-12 · P2 · iOS open · Android resolved · PDP - DEFAULT › Price — wrong colour · Colour · GWP · @Ben · ABC-123 · <issue page URL>`. Filters: `platform, severity, status, type, feature, category, round, screen, assignee, hasJira` (§9) and `since` (`yyyy-mm-dd` or `round-N`: issues created or changed since). Default `status=open`. Paged at ~8k tokens per page (`page=N`), with "Page 2 of 3" and previous/next URLs.
  - `issue/<n>.md` — everything about one issue: the ZIP's full block (status per platform, element — with path, node link and spec from Figma when precise —, type, feature, where, Expected, Measured, assignee, duplicate of / duplicates, Jira key), the description, every reply, the timeline (§6.2), the Figma frame link, the Snagboard link, the card image URL and **Screen design notes** (the screen's own notes, grouped, plus links to its shared component notes).
  - `screen/<key>.md` — one screen: category, state, step number, per-platform screen status and reviewed, current build shot per platform, its issues (one line each, with card URLs), Figma link, and **Design notes** (its own notes, grouped by source, each with its Figma node link, plus links to its shared component notes); the `.json` twin carries `designContext` and `sharedNotes`.
  - `notes.md` — **Shared notes**: the project's shared component notes once (S1 …: component, text, screen count with screen links, Figma node link); `.json` twin `sharedComponentNotes`.
  - `activity.md` — events newest first, `since=` date or `round-N` (default: the last 7 days), paged like issues.
  - `features.md` — the feature checklist (`snag-features@1`).
  - `rounds.md` — per round: started at, opened, resolved, persisting; the current round's re-check progress per platform.
  - `guide/rules.md` (statuses, rounds, severities, types, duplicates, IDs — the ZIP's data dictionary), `guide/glossary.md` (the §1 terms), `guide/formats.md` (`snag-changes@1` and `snag-suggestions@1` with examples), `guide/catalogue.md` (the active feature catalogue; anything that looks like a key or password in notes is shown as `[redacted]`).
  - `data.json` — the same schema as the ZIP's data.json (`snag-claude-export@1`, scope mode `hub`, all open issues, cards as URLs).

### 9.4 Visual facts ("Measured")

Computed on the server with sharp, never in the browser, and stored on the issue (`issues.visualFacts`), so the thread, exports and the hub show the same values.

- **When**: a build-side issue is created or moved; the alignment of its build shot is saved; for issues that follow the current shot (another platform without its own place), a new build shot on that platform. Runs after the response (it never slows a save). Existing issues are **backfilled**: opening the dashboard or a hub page measures up to 25 missing ones in the background; `npm run facts:backfill [--project <slug>]` does all. Design-side issues have none.
- **Per platform** where the issue sits on a build shot (its placement on that platform):
  - **Colour**: `sampled` = median of the 3×3 pixels at the pin (box: at its centre); `dominant` = the most common colour in the box (pin: a 24 design-px square around it), in 5-bit-per-channel buckets; `ink` = the most common colour that differs from the dominant one by ΔE > 10 (text or icon colour), when there is one. `expected` = the issue element's colour (text colour, or an icon's / shape's first fill), else the stored Expected colour (text element), else the colour of the annotated text element under the mapped centre. `deltaE` = CIEDE2000 between `ink ?? sampled` and `expected`; **match** when ΔE ≤ 3.0 (as the colour picker).
  - **Size** (boxes): the box mapped to design px (through the shot's saved alignment, else the shared width when the aspect ratios are within 15 %; otherwise `mapped: false` and no size or offset) vs the annotated element's box (Expected, else the element under the centre), when one's centre lies inside the other: `box 212×48 vs design 200×44 (+12, +4)`.
  - **Offset** (boxes): top-left difference in design px, only when the mapped box and the element overlap by IoU ≥ 0.5 ("clearly measurable").
- **Shown** in the thread (Measured), in export.md / tasks (a `Measured:` line), export.json and data.json (`visualFacts`), the hub's issue page and issues.md of the ZIP. The card caption is unchanged.

## 10. Import (wizard, team only)

1. **Choose package**: either pick one from **Packages waiting to import** (the *inbox*: zips the packager uploaded
   to storage under `inbox/<packageId>/` and registered in `inbox_packages` via `POST /api/inbox`; the list comes from the
   database, never from listing the bucket), listed newest first with name, date, size, screen count; `/import?inbox=<packageId>`
   preselects one; `/import?demo=1` preselects the small demo package bundled with the app at `/demo/sample.snagpkg.zip`) or drop/choose a `.snagpkg.zip` file. Inbox zips are downloaded by the browser from their public storage URL.
   After a successful import the inbox entry and its zip are deleted; the list also has a Delete button per package. Parsed in the browser (JSZip). Validate `manifest.json` with the shared zod schema; check every referenced file exists and image sizes match the manifest. Errors are shown as a readable list; nothing is uploaded until the package is valid.
2. **Summary**: project name (prefilled `<figmaFileName> — <rootNodeName>`), platforms (iOS + Android, both on), Figma link, counts per category, package warnings.
3. **Phone vs full length — step 1 of 2** (only if `variantGroups` is not empty): "We found N screens that exist twice: as a phone view and as a full-length view." Choice: **Full length only (recommended — no double work)** · **Phone view only** · **Both**.
4. **Phone vs full length — step 2 of 2**: grid of the pairs (both thumbnails side by side, similarity %, names). Each pair has a segmented control `Full | Phone | Both | Not the same screen` preset from step 1. "Not the same screen" keeps both as separate normal screens. Also lists **identical duplicates** (`duplicateGroups`) with "keep first" preselected.
5. **Screens**: categories as collapsible lists with checkboxes per screen (all on), category rename, category reorder (up/down). Counter "Importing 84 screens". Each row's thumbnail opens the Lightbox (all screens in the current order); clicking it never toggles the checkbox.
6. **Features** (skippable, never shown when resuming): "Detected 34 features on 81 screens" (detection §8.3 on the chosen screens, in the browser) + the **Unmapped components** list with Map to existing feature · Create new feature · Ignore. Catalogue changes save at once and the counts update. The same list is on the Features page later.
7. **Import**: creates the project (`status=importing`), uploads images/thumbs/annotations to storage (`projects/<projectId>/…`, concurrency 4, 3 retries with backoff), then registers screens in batches (≤ 2.5 MB per request). Progress bar with counts. Import is **idempotent and resumable**: screens are unique by `(projectId, key)`; if the tab closes, the project list shows "Import incomplete — Resume" which asks for the same package again (checked by `packageId`) and continues. On success → `status=ready` → feature detection runs on the server and stores the occurrences (if it fails the import still succeeds; Re-detect on the Features page) → open the first step.

**Refresh design data** (team, Features page; for projects imported before component data existed, or after the Figma file changed): pick an inbox package or a `.snagpkg.zip` of the **same Figma file** (`source.figmaFileKey` must equal the project's, else "This package is from another Figma file"). It shows "N of M screens match" (by screen key). Importing uploads and swaps the **annotations** (incl. components and design notes — `screens.designContext` is replaced too, null when the package has none) of the matching screens only; it never touches issues, build shots, reviews, categories, names or images — unless "Also update images" is ticked, then images and thumbs of matching screens are replaced too (issue positions are relative, so they stay). New files get new storage keys (`projects/<id>/<kind>/<key>.r<timestamp>.<ext>`), so nothing is served stale. Then detection re-runs.

### 10.1 Duplicate project (team only)

**Duplicate project…** is in the project card's ⋯ menu on `/` and in a ⋯ menu in the dashboard header. The dialog asks for a **name**
(default `<name> (copy)`) and what to include, all on by default: **Issues and replies** (same numbers, statuses and history),
**Build shots** (with overlay alignment), **Reviews, rounds and features** (reviewed ticks, `currentRound`, `firstPassCompletedAt`, feature
statuses/occurrences, journey marks, last feature detection). Issues need build shots (build-side issues sit on them), so while Issues is
ticked Build shots stays ticked. A project that is still importing can't be duplicated.

- **Rows**: one atomic database batch creates a new project (new id, new 12-char slug, status `importing` so nobody can open it half-made) and
  copies categories, screens (incl. soft-deleted ones), build shots, issues, replies and events with **new ids**, keeping issue `number`,
  `status`, `platformState`, `severity`, `duplicateOf`, timestamps and `lastIssueNumber`. Ids inside `platformState.place` and
  `visualFacts` point at the copied build shots. An event `project_copied` (`data.from = {id, name, slug}`) is added. Events follow their
  option (issue events with Issues, review/round/journey events with Reviews, rounds and features, `build_shot_added` with Build shots).
  Unticked = left out: no issues → `lastIssueNumber` 0 and numbering restarts at #1; no progress → round 1, nothing reviewed, no features
  (Re-detect fills them), and any copied issue/build shot is set back to round 1.
- **Claude hub**: the copy gets its own `claude_hubs` row with a **new key, disabled**; the original's key is never shared and the setup
  ticks and baseline are not copied.
- **Files**: every file under `projects/<id>/` (images, thumbs, annotations, build shots) is copied **inside the store** to
  `projects/<newId>/…` with the same relative path (R2 `CopyObject`; the local driver copies the file) — nothing is downloaded or re-uploaded.
  The copy owns its files, so deleting either project never breaks the other. A source file that no longer exists is skipped and counted
  (`missing`). URLs on other hosts are kept as they are.
- **Progress and resume**: `POST /api/projects/<id>/duplicate` (id = original; body `{name, options}`) does the rows and returns the new project;
  then the client calls `POST /api/projects/<newId>/copy` until `done` (each call copies files for ~20 s and saves `copiedFrom.progress`;
  repeating a call is safe). The dialog shows a progress bar and "N of M files". Closing it is fine: the card shows **Copying…** with
  **Resume**, and the copy's own page says it is still copying; resuming carries on from the saved count. When the last file is copied the
  project becomes `ready` and its `packageId` is restored. Deleting an unfinished copy works like any project.
- **Marker**: a copy shows **“Copy of <original name> · <date>”** on its dashboard and project card. It keeps the original's name even if
  the original is deleted later.

## 11. UI style

Simple, calm, professional. Light theme only (v1). Neutral greys, one accent (indigo-600), white panels with 1 px borders and 8–12 px radius, 8 px spacing grid, Inter 14 px base. Severity colours as in §6.2. Empty states use one pattern — icon, one sentence saying what to do next, one button. One primary button per area (the Next step owns the dashboard's). Every destructive action is either undoable (toast) or confirmed (dialog). A "Tools & shortcuts" help popover lists every tool and shortcut (see §6.1), incl. `F` Feature outlines. States never rely on colour alone (colour + icon + text). Works best on desktop ≥ 1280 px; on narrow screens show a usable read-only layout (single image, issues below).

### 11.1 Images

- **Lightbox** (one shared component, everyone): opens from every screen or issue thumbnail — import wizard (Phone/full, Pairs, Screens, Features), map (Enlarge), Features page, dashboard issue rows (incl. Suggested) and "Screens with most open issues", the issue thread (card), build-shot history. ← → move through the current set ("3 / 24"; stops at the ends). Zoom **Fit** (the first viewport fits, like Fit screen; cards and short images: the whole image) · **100 %** · **+** / **−** (keys `0`, `1`, `+`, `-`, Ctrl/⌘+wheel around the cursor), drag to pan, double-click toggles Fit / 100 %. Esc closes; focus is trapped while open and returns to the thumbnail. The URL never changes. Design vs build and phone vs full open **side by side** with a toggle (Side by side · Design · Build); issue rows open on their card with a toggle **Card · Screens** (the thread's **View card** shows the card only, since the screen is already on the canvas); build-shot history opens design vs each older shot. An item may carry a link (e.g. "Open step").
- **Hover preview**: resting the mouse ~400 ms on a thumbnail in a list or grid shows a large floating preview beside it (never on touch devices — `hover: none` — while a mouse button is down, or while the Lightbox is open). It is decorative; the thumbnail button is the accessible way in.
- **Size**: every thumbnail grid or list has S / M / L, remembered per browser per grid (`localStorage["snag:thumbs"]`); the map keeps its own per-project S/M/L (§7).
- Thumbnails are buttons labelled "Enlarge <name>" with alt text. Dashboard issue rows show the screen thumbnail with the issue's pin or box drawn on it (when it falls in the cropped thumbnail).

## 12. Quality bar

- Type-safe end to end; no `any` in app code.
- Every API route: zod input validation, consistent error JSON `{error: {code, message}}`, correct status codes (400/401/403/404/409/413/422).
- Loading skeletons only after first server render; optimistic updates for issue create/move/status with rollback on error.
- Accessibility: buttons are buttons, focus rings visible, dialogs trap focus, pins reachable via the side panel list.
- Performance: 150-screen project loads the step page in < 2 s on a normal connection; images have explicit sizes.
- Tests listed in each build prompt must pass before the prompt is marked done.
