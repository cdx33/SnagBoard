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
3. Commit with message `B0X: <summary>` on the current branch. **Do not push** — ask "Push now?"
   (pushing to `main` deploys to Vercel).
4. Print, exactly in this shape:
   ```
   ✅ B0X done — <one line>
   Check it: <1–3 things the user should click/try, with URLs>
   Next: B0Y — <title>. Start a NEW chat (/clear), set <model> · <effort> · <plan mode on/off>, then type: next
   ```

## Rules while building
- Follow `docs/SPEC.md` exactly. If it is ambiguous or seems wrong, **ask** (one short question with a
  recommended answer) — do not silently invent product behaviour. Small technical choices: decide, note them.
- Never add runtime AI calls, analytics, or third-party services not in the spec.
- Never commit secrets. `.env.local`, `packages/`, `.packager-cache/` stay git-ignored. Never print tokens.
- Never run destructive DB commands (drop, truncate, reset) against `DATABASE_URL` without asking.
  Migrations go through drizzle-kit migration files that are committed.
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
