# B01 — Foundation

**Model** Opus 5.5 · **Effort** high · **Plan mode ON** (show the plan, wait for "go").
**Read**: `docs/SPEC.md` (all), `docs/PACKAGE-FORMAT.md` §1 (for the shared schema).

## Goal
A deployed, empty-but-real Snagboard: Next.js app with database, Blob, team unlock, name identity,
shared schemas, base UI shell — so every later prompt only adds features.

## Before coding — check with the user (one message, then wait)
- Confirm Vercel project exists and is linked to this GitHub repo, Neon and Blob are connected (README §2).
- Check this session can see `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `TEAM_PASSCODE`, `SESSION_SECRET` as
  environment variables (presence only — never print values) and can reach the Neon host and the npm registry.
  If not, tell the user exactly what to add in the Claude Code environment settings (README §3).
- Confirm `TEAM_PASSCODE` and `SESSION_SECRET` are set in Vercel (Production + Preview + Development).

## Build
1. Scaffold in the repo root, keeping `docs/`, `prompts/`, `CLAUDE.md`, `PROGRESS.md`, `README.md` untouched
   (create-next-app refuses a non-empty folder: scaffold into a temp folder and move the files in, merging
   `.gitignore` and leaving our README in place):
   Next.js latest stable, App Router, TypeScript strict, `src/` dir, ESLint, Tailwind, shadcn/ui (button, input,
   textarea, dialog, popover, dropdown-menu, tabs, toast/sonner, tooltip, badge, progress, select, checkbox,
   skeleton), lucide-react, Inter via `next/font`.
2. Folders: `src/app`, `src/components`, `src/server` (db, auth, services), `src/lib`, `shared/` (zod schemas,
   importable by app and packager via a tsconfig path alias `@shared/*`), `packager/` (empty placeholder with README).
3. Scripts: `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test` (vitest), `test:e2e`
   (playwright), `db:generate`, `db:migrate`, `db:studio`. Node version pinned in `package.json` engines and `.nvmrc` (current LTS).
4. Env: `src/server/env.ts` validates with zod (SPEC §3 list). Missing vars → readable error page in dev,
   clear build error in prod. `.env.example` with comments.
5. Database: Drizzle schema for **all** tables in SPEC §4 (even if unused yet), indexes, first migration
   committed. `db:migrate` runs on Vercel build via `"vercel-build": "npm run db:migrate && next build"`
   (migrations must be safe to re-run).
6. Shared schemas in `shared/`: `package-schema.ts` (manifest + annotations, SPEC/PACKAGE-FORMAT §1),
   `suggestions-schema.ts` (§3), `export-schema.ts` (`snag-export@1`, can be a stub with TODO for B07),
   `constants.ts` (severities, statuses, allowed transitions, limits like 15 MB, 2–60 chars…).
   Unit tests for the package schema with a valid and several invalid manifests.
7. Auth (SPEC §2): `POST /api/auth/unlock` (passcode → HMAC-signed `snag_team` cookie, 30 days, httpOnly,
   Secure, SameSite=Lax; rate limit via `auth_attempts`), `POST /api/auth/lock`, `getTeam()` server helper,
   `requireTeam()` for routes, `x-snag-passcode` header support for API clients. Same-origin check helper for
   mutating routes. Display name: small dialog component `NameGate` + `useDisplayName()` hook
   (localStorage `snag:name` + cookie `snag_name`), validated 2–40 chars.
8. Middleware/headers: `X-Robots-Tag: noindex, nofollow` on everything; `robots.txt` disallow all.
9. Pages: `/` (team: empty project list with "New project" button linking to `/import` placeholder;
   non-team: "Ask your team for a project link" + unlock form), `/p/[slug]` placeholder returning the proper
   "Project not found" page for unknown slugs, global error and not-found pages. App shell: top bar with app
   name, consistent spacing, toasts.
10. Health: `GET /api/health` → `{ok, db: true/false, blob: true/false}` (team only shows details).
11. `README.md` "Develop locally" section updated if anything differs.

## Tests
- Vitest: env schema, package schema, passcode compare + cookie sign/verify, allowed status transitions.
- Playwright smoke: home page renders for a non-team visitor; unlock with the test passcode shows the project list.

## Done when
- `npm run build` passes locally; lint, typecheck, tests green.
- After the user pushes: production URL shows the home page; `/api/health` reports db and blob OK when unlocked.
- Hand-off per `CLAUDE.md` (ask before pushing).
