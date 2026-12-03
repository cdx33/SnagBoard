# Snagboard

Design snagging for mobile apps: Figma screens become steps, the team pins issues on the design or on
build screenshots, and the results come out as clean reports for Jira, Cursor or Claude.
No AI runs inside the app.

```
Figma link ──(packager, Claude Code)──► .snagpkg.zip ──(import wizard)──► project on Vercel
     review steps · pins · build shots · map · dashboard · rounds
                         └──► export.md / .csv / .json · brief.md ──► Jira, Cursor, Claude
```

- Product rules: `docs/SPEC.md` · Package and report formats: `docs/PACKAGE-FORMAT.md` · Packager rules: `docs/PACKAGER.md`
- Build plan and status: `PROGRESS.md` · Rules for Claude Code: `CLAUDE.md`

---

## 1. Put this in a GitHub repo
1. Create an empty **private** GitHub repo, e.g. `snagboard`.
2. Add every file from this pack, keeping the folders (`CLAUDE.md`, `PROGRESS.md`, `README.md`, `docs/`, `prompts/`).
   Commit to `main`.
3. Clone it locally and open a terminal in the folder.

## 2. Set up Vercel (once, ~10 minutes)
1. vercel.com → **Add New → Project** → import the GitHub repo (framework: Next.js). The first deploy may fail
   until B01 has run — that's expected.
2. Project → **Storage** → add **Neon** (Postgres) → connect to the project (all environments). This sets `DATABASE_URL`.
3. Project → **Storage** → add **Blob** → connect. This sets `BLOB_READ_WRITE_TOKEN`.
4. Project → **Settings → Environment Variables**, add for all environments:
   - `TEAM_PASSCODE` — the team passcode (share privately).
   - `SESSION_SECRET` — 32+ random characters (e.g. `openssl rand -base64 32`).
   - optional `NEXT_PUBLIC_JIRA_BASE_URL` — e.g. `https://yourco.atlassian.net`.
5. **Function region**: Settings → Functions → London (lhr1), next to the database.

Share the **production** URL (`<project>.vercel.app` or your domain). Preview URLs are behind Vercel login by default.

## 3. Build it with Claude Code (on the web, connected to GitHub)
Each build prompt is one focused chunk. Run them in order, **one prompt per new session**.

**Once — set up the Claude Code cloud environment** for this repo (environment settings):
- Environment variables: `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `TEAM_PASSCODE`, `SESSION_SECRET` (copy the values
  from Vercel), `SNAGBOARD_URL` (your production URL), and `FIGMA_TOKEN` when you have it (needed from B02).
  Tip: in Neon, create a `dev` branch and use *its* connection string here, so builds and tests never touch real data.
- Network access: allow at least the npm registry, your Neon host (`*.neon.tech`), `*.blob.vercel-storage.com`,
  `vercel.com`, `api.figma.com` and Figma's image host (`*.figma.com` / `figma-alpha-api.s3.us-west-2.amazonaws.com`) —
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

## 4. Use it
1. **Make a package** (Claude Code session on this repo): `Run prompts/USE-01-make-package.md for: <figma page link>`
   → Claude replies with an **Import it** link (the package waits in the app's inbox).
2. **Import**: open that link → unlock with the passcode → choose Full / Phone / Both for repeated screens → Import.
   (You can also drop a `.snagpkg.zip` file on **New project**.)
3. **Share** the project link. People enter their name once and can comment.
4. **Review**: go step by step, paste build screenshots (Cmd/Ctrl+V), click to pin issues, name the element,
   mark the screen Reviewed (`R`). `M` opens the map. The project reopens where you left it.
5. **Dashboard** unlocks after the first pass: counts, rounds, re-check, exports.
6. **Claude review** (optional): `prompts/USE-02-review-with-claude.md` → paste its suggestions in the dashboard →
   accept/reject.
7. **Jira**: CSV import, or `prompts/USE-03-jira-from-export.md` in Cursor/Claude → paste Jira keys back.
8. **Next build**: Start new round → upload new build shots → Start re-check → Still there / Fixed.

## 5. Develop locally
Requires Node 24 (see `.nvmrc`; Node 22 also works).
```bash
npm install
cp .env.example .env.local   # fill in values (use a Neon dev branch for DATABASE_URL)
npm run db:migrate           # applies committed migrations in drizzle/ (safe to re-run)
npm run dev                  # http://localhost:3000
```
Checks: `npm run lint` · `npm run typecheck` · `npm test` (Vitest) · `npm run test:e2e` (Playwright; starts its own
dev server on port 3100 and needs `TEAM_PASSCODE` + a reachable database).

Database changes: edit `src/server/db/schema.ts` → `npm run db:generate` → commit the new file in `drizzle/`.
Vercel runs `npm run db:migrate && next build` (`vercel-build`), so merged migrations apply on deploy.
If env vars are missing the app shows a "not set up yet" page listing them, and Vercel builds fail with the same list.

**Claude Code on the web:** env vars come from the cloud environment, not `.env.local`. Outbound HTTPS goes through
a proxy that Node's `fetch` ignores by default, so prefix local commands that talk to Neon/Blob with
`NODE_USE_ENV_PROXY=1` (e.g. `NODE_USE_ENV_PROXY=1 npm run db:migrate`); Playwright sets it for its dev server.
WebSockets don't pass that proxy, which is why the app uses Neon's HTTP driver.
