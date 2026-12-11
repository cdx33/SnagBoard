# Snagboard

Design snagging for mobile apps: Figma screens become steps, the team pins issues on the design or on
build screenshots, and the results come out as clean reports for Jira, Cursor or Claude.
No AI runs inside the app.

```
Figma link ──(packager, Claude Code)──► .snagpkg.zip ──(import wizard)──► project on Vercel
     review steps · pins · build shots · map · dashboard · rounds
                         └──► Send to… · export.md / .csv / .json · brief.md ──► Jira, Cursor, Claude
```

- Product rules: `docs/SPEC.md` · Package and report formats: `docs/PACKAGE-FORMAT.md` · Packager rules: `docs/PACKAGER.md`
- Build plan and status: `PROGRESS.md` · Rules for Claude Code: `CLAUDE.md`

---

## 1. Put this in a GitHub repo
1. Create an empty **private** GitHub repo, e.g. `snagboard`.
2. Add every file from this pack, keeping the folders (`CLAUDE.md`, `PROGRESS.md`, `README.md`, `docs/`, `prompts/`).
   Commit to `main`.
3. Clone it locally and open a terminal in the folder.

## 2. Set up Vercel and Cloudflare R2 (once, ~15 minutes)
1. vercel.com → **Add New → Project** → import the GitHub repo (framework: Next.js). The first deploy may fail
   until B01 has run — that's expected.
2. Project → **Storage** → add **Neon** (Postgres) → connect to the project (all environments). This sets `DATABASE_URL`.
   **Previews:** Neon preview branching (a database branch per preview deployment) hits the free plan's branch limit.
   Turn preview branching **off** in the Neon integration, create a `dev` branch in Neon, and set `DATABASE_URL` for
   **Preview** to the dev branch's connection string (Production keeps the main database).
3. **Files go to Cloudflare R2** (dash.cloudflare.com → **R2 Object Storage**):
   1. **Create bucket**, e.g. `snagboard-files` → that name is `R2_BUCKET`.
   2. Bucket → **Settings → Public access**: turn on the **r2.dev subdomain** (or connect a custom domain). The URL it
      shows, e.g. `https://pub-xxxx.r2.dev`, is `R2_PUBLIC_URL` (no trailing slash).
   3. Bucket → **Settings → CORS policy → Add/Edit** and paste [`docs/r2-cors.json`](docs/r2-cors.json):
      ```json
      [
        {
          "AllowedOrigins": ["*"],
          "AllowedMethods": ["GET", "HEAD", "PUT"],
          "AllowedHeaders": ["content-type", "if-none-match"],
          "ExposeHeaders": ["ETag"],
          "MaxAgeSeconds": 3600
        }
      ]
      ```
      Browsers upload straight to R2 with short-lived signed URLs and read inbox zips/annotations from the public URL;
      `*` keeps production, every preview URL and localhost working (the signature, not CORS, protects uploads).
      With an admin token, `npm run storage:cors` applies and reads back the same rule.
   4. R2 overview → **Manage API tokens → Create API token**: permission **Object Read & Write**, *Apply to specific
      buckets only* → your bucket. Copy the **Access Key ID** (`R2_ACCESS_KEY_ID`) and **Secret Access Key**
      (`R2_SECRET_ACCESS_KEY`). Your **Account ID** (R2 overview, right side) is `R2_ACCOUNT_ID`.
   5. If the bucket was created with a **jurisdiction** (bucket → Settings shows e.g. *European Union*), set
      `R2_JURISDICTION=eu` (or `fedramp`). Its S3 endpoint is then `<R2_ACCOUNT_ID>.eu.r2.cloudflarestorage.com`;
      without it every R2 call fails with `AccessDenied`. Leave it unset for normal buckets.
4. Project → **Settings → Environment Variables**, add for all environments:
   - `TEAM_PASSCODE` — the team passcode (share privately).
   - `SESSION_SECRET` — 32+ random characters (e.g. `openssl rand -base64 32`).
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` — from step 3,
     plus `R2_JURISDICTION` if your bucket has one (step 3.5).
     (`STORAGE_DRIVER` is not needed: production defaults to `r2`.)
   - optional `NEXT_PUBLIC_JIRA_BASE_URL` — e.g. `https://yourco.atlassian.net`.
5. **Function region**: Settings → Functions → London (lhr1), next to the database.

Share the **production** URL (`<project>.vercel.app` or your domain). Preview URLs are behind Vercel login by default.

## 3. Build it with Claude Code (on the web, connected to GitHub)
Each build prompt is one focused chunk. Run them in order, **one prompt per new session**.

**Once — set up the Claude Code cloud environment** for this repo (environment settings):
- Environment variables: `DATABASE_URL`, `TEAM_PASSCODE`, `SESSION_SECRET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL`, `R2_JURISDICTION` if set (copy the values from Vercel), `SNAGBOARD_URL` (your production URL),
  and `FIGMA_TOKEN` when you have it (needed from B02). The packager publishes to the inbox through the production app
  (`SNAGBOARD_URL` + `TEAM_PASSCODE`) and uploads the zip to R2; the dev server and tests use local files.
  Tip: in Neon, create a `dev` branch and use *its* connection string here, so builds and tests never touch real data.
- Network access: allow at least the npm registry, your Neon host (`*.neon.tech`), the R2 API host
  (`<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, or `<R2_ACCOUNT_ID>.eu.r2.cloudflarestorage.com` for an EU bucket), your `R2_PUBLIC_URL` host (e.g. `pub-xxxx.r2.dev`), your production app
  host, `vercel.com`, `api.figma.com` and Figma's image host (`*.figma.com` / `figma-alpha-api.s3.us-west-2.amazonaws.com`) —
  or choose full access.

**Every time:**
1. Start a new Claude Code session on the repo (from `main`, after merging the previous PR).
2. Set the model and effort from the table in `PROGRESS.md` (`/model`; effort in the same picker or `/effort`,
   depending on your Claude Code version).
3. Plan mode where the table says **on**: press **Shift+Tab** until it shows plan mode. Read the plan, then approve.
4. Type:
   ```
   next
   ```
   Claude reads `CLAUDE.md` → `PROGRESS.md` → the next prompt, builds, tests, pushes a branch, opens a PR and ends with
   "Next: B0X … start a new session, set …, then type: next".
5. Check the PR's Vercel preview link, then **merge the PR** — that deploys to production.

**First time only**, paste this instead of `next`:
```
Read CLAUDE.md, docs/SPEC.md and PROGRESS.md. Confirm you understand the run-next protocol in one short paragraph, then run the next build prompt.
```

**When to stay in the same chat:** small fixes to what the current prompt just built ("the pin colour is wrong").
**When to start a new chat:** every new build prompt, or when the chat gets long or confused. All state is in the repo,
so nothing is lost.

| Prompt | Model | Effort | Plan mode | Why |
|---|---|---|---|---|
| B01 Foundation | Opus 5.5 | high | on | architecture choices everything depends on |
| B02 Packager | Opus 5.5 | high | on | detection rules, real Figma run, tuning |
| B03 Import | Opus 5.5 | high | on | uploads, limits, resume |
| B04 Step view | Opus 5.5 | high | on | canvas maths, core UX |
| B05 Issues | Opus 5.5 | high | on | interaction details, concurrency |
| B06 Map & dashboard | Sonnet 5.5 | high | off | well-specified UI |
| B07 Outputs | Sonnet 5.5 | medium | off | formats are fully specified |
| B08 Hardening | Opus 5.5 | high | on | review first, then fix |

## 4. Use it (team flow)
**Where am I?** Every project shows its **journey** — Imported · Features (optional) · Screenshots · Review · Triage & hand
off · Fixing · Re-check · Ready for sign-off — on the dashboard and as a small "3/8 · Screenshots" chip in every top bar, with
one **Next step** and its button. Following that button walks a project from import to sign-off. **?** → "How Snagboard
works" explains each stage.

1. **Package**: in Claude Code on this repo, `Run prompts/USE-01-make-package.md for: <figma page link>` → it replies with an **Import it** link.
2. **Import**: open the link → unlock with the team passcode → choose Full / Phone / Both for repeated screens → **Import**.
   (Or drop a `.snagpkg.zip` on **New project**.)
3. **Share** the project link (`/p/<slug>`). Everyone enters a name once; no accounts.
4. **Review** each screen: paste a build screenshot (Cmd/Ctrl+V), click to pin an issue or drag a box, name the element, pick P1–P3.
   Projects check **iOS and Android** by default: the **[iOS | Android]** toggle (or **P**) above the build picks the
   platform; build shots, Reviewed and each issue's status are kept per platform ("Also on Android" in the thread).
   **Inspect**: hover the design to see an element's specs in the Inspector, hold **Alt/⌥** to measure spacing, press
   **I** for the colour picker (click copies the hex; on the build it shows ✓/✗ against the design colour). In Overlay
   (**O**), **Align** lines the build shot up with the arrows. Issues can carry a type (Colour, Font, Spacing…).
5. Press **R** (or "Mark reviewed & next") on each screen, per platform. **M** opens the map, **?** lists every shortcut.
6. When every screen is reviewed on every platform the **dashboard** unlocks: counts per platform, issue list with
   filters (platform, assignee / Mine), exports.
7. **Claude review** (optional): `prompts/USE-02-review-with-claude.md` → **Paste from Claude** → accept or reject them.
   **Round-trip with a Claude chat or Project** (`docs/CLAUDE-PROJECT.md`): **Export for Claude** (dashboard, issue list,
   Outputs or the step ⋯ menu) → pick a preset (Triage · Round report · Full archive), check the token estimate →
   **Download ZIP** (or **Copy live link**) → in claude.ai attach it with the **Triage with Claude** template → paste
   Claude's `snag-changes@1` block into **Paste from Claude** → check the preview → **Apply** (one **Undo** per batch).
   Mark duplicates in the thread ("Mark as duplicate of #…"); they collapse under the original and aren't counted.
8. **Hand off** with **Send to…** (dashboard, selected rows, or one issue): pick a task — Create Jira tickets, Fix with
   Venn proposal, Dev handoff, Find duplicates, Triage with Claude, Project update, Stand-up or Client summary — then **Copy** (instructions + data), **Copy link**
   or download. Handoffs remember what was sent, so "Only new or changed" sends just the rest next time.
   Templates live in `prompts/send/`.
9. **Venn proposals** (store-config fixes): the team sets the project's **Venn store** (Dashboard → Outputs); **Fix with
   Venn proposal** (thread, issue list, screen, feature) → Copy task → paste into Cursor with the Venn MCP and the
   **Cursor rules** file → it drafts a UAT proposal → paste its `SNAG-n → proposal <url>` lines into **Paste from Claude**.
10. **Jira**: Send to… → Create Jira tickets (or download `export.csv` for Jira's CSV import) → paste the keys back with **Paste from Claude** (or **Paste Jira keys**).
11. **New build**: **Start new round** → upload new build shots → **Start re-check** → Still there / Fixed for each issue.
12. Done with a project: **Archive** it on the start page (read-only, exports still work; Restore any time).

## 5. Develop locally
Requires Node 24 (see `.nvmrc`; Node 22 also works).
```bash
npm install
cp .env.example .env.local   # fill in values (use a Neon dev branch for DATABASE_URL)
npm run db:migrate           # applies committed migrations in drizzle/ (safe to re-run)
npm run dev                  # http://localhost:3000
```
Files: in dev and tests `STORAGE_DRIVER` defaults to `local` — uploads go to `./.storage/` (git-ignored) through
`/api/storage/*`, no R2 needed. Set `STORAGE_DRIVER=r2` and the `R2_*` vars to try the real bucket locally.
Checks: `npm run lint` · `npm run typecheck` · `npm test` (Vitest) · `npm run test:e2e` (Playwright; starts its own
dev server on port 3100 and needs `TEAM_PASSCODE` + a reachable database).

**Tests without Neon (local Postgres):** `scripts/local-db.sh up` starts a local Postgres 16 cluster (Debian/Ubuntu
`pg_ctlcluster`, as in the Claude Code cloud container), creates `snag_e2e` and `snag_unit`, starts a small shim that
speaks Neon's HTTP protocol (`scripts/neon-local-http.ts`, port 4444) and migrates both. Then point the app at it:
```bash
source <(scripts/local-db.sh env)   # NEON_LOCAL_HTTP_URL, TEST_DATABASE_URL (snag_unit), TEST_E2E_DATABASE_URL (snag_e2e), NO_PROXY
npm test
npm run test:e2e
```
Tests and e2e **never use `DATABASE_URL`** (it may be the production database): they use `TEST_DATABASE_URL` /
`TEST_E2E_DATABASE_URL`, and refuse to start if that is the same database as `DATABASE_URL` or is not on localhost
(`tests/db-guard.ts`). Without `TEST_DATABASE_URL` the database tests are skipped and e2e does not start.
`NEON_LOCAL_HTTP_URL` is ignored on Vercel. `UX_REVIEW=1 npx playwright test e2e/ux-review.spec.ts` re-captures the
step-view screenshots in `docs/ux-review/`.

Database changes: edit `src/server/db/schema.ts` → `npm run db:generate` → commit the new file in `drizzle/`.
Vercel runs `npm run db:migrate && next build` (`vercel-build`), so merged migrations apply on deploy.
If env vars are missing the app shows a "not set up yet" page listing them, and Vercel builds fail with the same list.

**Claude Code on the web:** env vars come from the cloud environment, not `.env.local`. Outbound HTTPS goes through
a proxy that Node's `fetch` ignores by default, so prefix local commands that talk to Neon/R2 with
`NODE_USE_ENV_PROXY=1` (e.g. `NODE_USE_ENV_PROXY=1 npm run db:migrate`); Playwright sets it for its dev server.
WebSockets don't pass that proxy, which is why the app uses Neon's HTTP driver.

## 6. Troubleshooting

| Problem | What to do |
|---|---|
| **Figma 403** when making a package | The `FIGMA_TOKEN` can't read that file: open the file in Figma with the token's account (it needs at least view access), or create a new personal access token with *File content: read* and update the environment variable. A 404 means the link or node id is wrong. |
| **Upload fails / "too large"** | Build shots: PNG, JPG or WebP up to 15 MB. Vercel functions accept at most 4.5 MB per request, so files go straight from the browser to R2 with a signed URL — check the `R2_*` variables are set in Vercel (all environments) — `AccessDenied` on every call usually means a jurisdiction bucket without `R2_JURISDICTION` — the API token has *Object Read & Write* on the bucket, and the bucket's CORS policy matches `docs/r2-cors.json` (a CORS error in the browser console means it's missing). Re-stitching a stitched build shot reads its saved screenshots in CORS mode too: with the rule missing the dialog says "Screenshot N couldn't be loaded from storage" and the console shows `[stitch] couldn't load a saved screenshot`; `npm run storage:smoke` prints a `CORS GET` line to check it. API bodies over their limit get `413` (see `docs/API.md`). |
| **Preview deployment fails in ~1 second / "Branch limit reached"** | Neon preview branching hit the free plan's branch limit. Previews should use the Neon `dev` branch: in the Neon integration turn preview branching off, set `DATABASE_URL` for **Preview** to the dev connection string, and delete old `preview/…` branches in Neon. Production deploys don't create branches. |
| **Preview link asks for a Vercel login** | Preview deployments are protected by default. Test on the production URL, or turn off *Settings → Deployment Protection → Vercel Authentication* for previews. |
| **Import stopped halfway** (tab closed, network) | The start page shows "Import incomplete — Resume". Choose the **same** package again; finished screens are skipped and it continues. Or delete the project and import again. |
| **"This project is archived"** | Archived projects are read-only. A team member restores it from the start page (⋯ → Restore). |
| **Wrong passcode, then "Try again in 10 minutes"** | Five wrong passcodes from one network lock it for 10 minutes. Wait, then use the right passcode. |
| **"The app is not set up yet"** page | An environment variable is missing; the page lists which. Add it in Vercel and redeploy. |
| **Someone else's change overwrote mine?** | It can't: every edit sends a version, and a stale one shows "Someone else changed this — updated to the latest" while keeping your text in the box. |
