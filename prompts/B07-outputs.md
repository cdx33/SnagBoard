# B07 — Outputs: exports, crops, AI brief, suggestions, Jira keys, API

**Model** Sonnet 5.5 · **Effort** medium · **Plan mode off**.
**Read**: `docs/SPEC.md` §9; `docs/PACKAGE-FORMAT.md` §2 and §3; `src/server/stats.ts`.

## Goal
Everything leaves the app in clean, stable formats that a person, Jira CSV import, Cursor or Claude can use —
and Claude's findings come back in as *suggestions* a person must accept.

## Build
1. Shared filter parser for `status, severity, category, round, source, hasJira` (default `status=open`).
2. `export.md` — exactly the "Snag report format" (stable ordering, absolute URLs from the request host,
   "Expected (design specs)" only when an annotation text box contains the pin/box centre).
3. `export.csv` — Jira CSV columns per SPEC, BOM, proper escaping; label `snag-<slug>-<number>`.
4. `export.json` — `snag-export@1`; finish the schema in `shared/export-schema.ts` and validate output in tests.
5. `crop.png` and `compare.png?tile=N` with sharp (cache headers: `public, max-age=300`); draw pin/box in the
   severity colour; handle missing build shot (compare shows design only + "No build shot" label).
6. `brief.md` — data-only brief (SPEC §9): project facts and counts, then per category → per screen: display
   name, state, step URL, design image URL, compare tile URLs, annotations URL, open issues one line each.
   No instructions to AI in it.
7. **Paste Claude suggestions** dialog (dashboard + step view menu): paste JSON → validate with shared schema →
   preview table with errors → "Add N suggestions" → created as `suggested`/`claude`. Same logic behind
   `POST /api/p/[slug]/suggestions` (passcode header).
8. **Suggested issues UI**: purple dashed markers; in the thread: **Accept** / **Reject**; dashboard tile links to a
   list with "Accept all on this screen" (team).
9. **Paste Jira keys** dialog (team) + `PATCH /api/p/[slug]/issues/[number]` with `jiraKey` (passcode). Chips link
   to `NEXT_PUBLIC_JIRA_BASE_URL/browse/KEY` when set. Exports skip issues with a Jira key when `hasJira=false`.
10. `docs/API.md` — every public endpoint: method, auth, params, example request/response, error codes.
11. Dashboard outputs section: buttons with the current filters applied + "Copy link" for each export.

## Tests
- Snapshot tests for `export.md` and `export.csv` on a fixed dataset; JSON validates against the schema.
- Suggestions: valid paste creates suggested issues; unknown screen key reported and skipped; build target without build shot rejected.
- Playwright: download each export from the dashboard; paste suggestions → accept one → it becomes open and counted.

## Done when
- A CSV export imports into Jira's CSV importer with Summary/Description/Priority/Labels mapped (tell the user how to test it).
- Hand-off per `CLAUDE.md`.
