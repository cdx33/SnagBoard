# CLAUDE.md — rules for working in this repo

This repo builds **Snagboard** (design-vs-build snagging app on Vercel) and contains the prompts that
build and use it. Claude Code loads this file automatically.

## Read first, every session
1. `docs/SPEC.md` — product rules (single source of truth).
2. `PROGRESS.md` — what is done and what comes next.
3. Only the docs the current prompt names (`docs/PACKAGE-FORMAT.md`, `docs/PACKAGER.md`, `docs/API.md`).

## "Run the next build prompt" protocol
When the user says **"next"**, **"run the next prompt"** or similar:
1. Open `PROGRESS.md`, find the first build prompt not marked `[x]`.
2. If the previous prompt is marked `[~]` (in progress / blocked), stop and tell the user what is unfinished
   instead of starting a new one.
3. Say in one line which prompt you are running and the recommended model/effort/plan mode from the
   table in `PROGRESS.md`. If the session clearly does not match (e.g. not in plan mode where required),
   say so once and continue only if the user confirms.
4. Read `prompts/<that file>` and do it completely, including its tests and its "Done when" list.
5. Finish with the **hand-off** (below). Never start the following prompt in the same turn.

The user can also name a prompt directly ("run B04"); then run that one, after checking its
"Requires" line in `PROGRESS.md`.

## Hand-off at the end of every prompt
1. Run `npm run lint`, `npm run typecheck`, `npm test` (and e2e if the prompt says so). Fix failures.
2. Update `PROGRESS.md`: mark the prompt `[x]` (or `[~]` with a one-line reason), add notes under
   "Decisions & deviations" for anything that differs from the spec, and the date.
3. Commit with message `B0X: <summary>` and push to the session's working branch (never to `main`).
   Open or update a pull request into `main`. Vercel builds a **preview deployment** for it; give the user its
   URL if you can see it. Merging the PR (done by the user) deploys to production.
4. Print, exactly in this shape:
   ```
   ✅ B0X done — <one line>
   Check it: <1–3 things the user should click/try, with URLs>
   Merge: <PR link> → then production updates
   Next: B0Y — <title>. Start a NEW session (after merging), set <model> · <effort> · <plan mode on/off>, then type: next
   ```

## Rules while building
- Follow `docs/SPEC.md` exactly. If it is ambiguous or seems wrong, **ask** (one short question with a
  recommended answer) — do not silently invent product behaviour. Small technical choices: decide, note them.
- Never add runtime AI calls, analytics, or third-party services not in the spec.
- Never commit secrets. `.env.local`, `packages/`, `.packager-cache/` stay git-ignored. Never print tokens.
- This project is usually built in **Claude Code on the web** (cloud session on the GitHub repo). Secrets come from
  the session's environment variables, not from `.env.local`. If a needed variable or network access is missing,
  say exactly which one and stop — don't work around it.
- Each session starts from the branch it was opened on. If the previous prompt's PR isn't merged yet, say so and
  ask whether to wait or to continue on top of that branch.
- Never run destructive DB commands (drop, truncate, reset) against `DATABASE_URL` without asking.
  Migrations go through drizzle-kit migration files that are committed.
- **`DATABASE_URL` can be the PRODUCTION database (Neon main).** Never run tests, e2e, seeds, resets, truncates or migrations
  against it. All tests use the local Postgres (`scripts/local-db.sh up`, then `source <(scripts/local-db.sh env)` →
  `TEST_DATABASE_URL`, `TEST_E2E_DATABASE_URL`, `NEON_LOCAL_HTTP_URL`). The Vitest setup (`tests/unit/setup-db-guard.ts`) and
  `playwright.config.ts` use `tests/db-guard.ts`: they refuse to start when the test database is the same as `DATABASE_URL`
  or not on localhost, and they never pass `DATABASE_URL` through to the tests / dev server.
- Migrations reach production only through the Vercel deploy (`vercel-build`) after the user merges the PR.
- Read-only checks against `DATABASE_URL` are fine. Any script that writes to it needs the user's explicit "yes" **each time**,
  after telling them what it will change and how many rows.
- Keep shared contracts in `shared/` (zod schemas for package, export, suggestions). App and packager import them.
- TypeScript strict, no `any`, small components, server code in `src/server/`, route handlers thin.
- UI copy: short, plain English, says what to do next. Use the spec's terms (Screen, Issue, Build shot, Round…).
- Prefer editing existing files over creating parallel versions. Delete dead code you create.
- When unsure how something looks, run the dev server and check it in the browser if a browser tool is available;
  otherwise describe what the user should check.

## Using the app's prompts (not build prompts)
- Make a design package: `prompts/USE-01-make-package.md`
- Review a project with Claude: `prompts/USE-02-review-with-claude.md`
- Create Jira tickets from an export: `prompts/USE-03-jira-from-export.md`
