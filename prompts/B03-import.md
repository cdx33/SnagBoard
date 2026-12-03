# B03 — Import wizard and projects

**Model** Opus 5.5 · **Effort** high · **Plan mode ON**.
**Read**: `docs/SPEC.md` §2, §4, §10, §11; `docs/PACKAGE-FORMAT.md` §1.

## Goal
A team member drops a package into `/import`, makes the phone/full choices in two steps, and gets a ready
project with all images in Blob — reliably, resumably, without hitting Vercel's 4.5 MB body limit.

## Build
1. `/import` (team only; others → redirect to `/` with unlock). Wizard with a step indicator, Back/Next,
   and nothing uploaded before the final "Import" click. Steps exactly as SPEC §10:
   choose package → summary → phone/full step 1 (global choice) → phone/full step 2 (per pair + duplicates)
   → screens (include/exclude, rename/reorder categories) → import progress.
   Skip the two phone/full steps when the package has no variant or duplicate groups.
   Step 1 has two sources: **Packages waiting to import** (inbox, SPEC §10: `GET /api/inbox` lists
   `inbox/*/info.json` via `@vercel/blob` `list`, team only; `DELETE /api/inbox/[packageId]`; `?inbox=` preselects)
   and file drop. Delete the inbox package after a successful import.
2. Browser-side parsing with JSZip in a Web Worker (keeps the UI responsive): validate manifest with the shared
   schema, check files exist, read image headers for real sizes. Show errors as a list with the screen name.
3. Choices → final screen list. Rules: "Full" keeps the full screen and drops the phone one; "Phone" the reverse;
   "Both" keeps both with `variantKind` set and the same `variantGroupKey`; "Not the same screen" keeps both
   with no variant group. Duplicates: keep the first by default. Keep original order.
4. Server:
   - `POST /api/projects` (team) → creates project `status=importing`, categories; returns `projectId`, `slug`.
     If a project with the same `packageId` is `importing`, return it instead (resume).
   - `POST /api/blob/upload` → `handleUpload` from `@vercel/blob/server`/`@vercel/blob/client` docs:
     `onBeforeGenerateToken` checks team cookie, path prefix `projects/<projectId>/`, content types
     (`image/webp`, `image/png`, `application/json`), max sizes; `allowOverwrite: true` for resume.
   - `POST /api/projects/[id]/screens` (team) → batch-register screens (≤ 2.5 MB JSON); upsert by `(projectId, key)`.
   - `POST /api/projects/[id]/finish` → verifies screen count, sets `status=ready`.
5. Upload loop in the browser: per screen upload image, thumb, annotations (concurrency 4, 3 retries with
   backoff), then register in batches. Progress bar "Uploading 37 / 84 screens". Cancel button (keeps what is done).
   `beforeunload` warning while importing.
6. Home page `/` (team): project cards (name, created, screens count, open issues count, status). `importing`
   projects show "Import incomplete — Resume" (opens `/import?resume=<projectId>` asking for the same package,
   checked by `packageId`). Card menu: Rename, Archive, Delete (type the project name to confirm; deletes DB rows
   and Blob files under the prefix).
7. After finish → redirect to `/p/<slug>` (B04 builds the step view; until then a simple list of screens is fine).

## Tests
- Unit: choice resolution (all 4 pair choices × global presets, duplicates).
- Playwright: unlock → import `e2e/fixtures/sample.snagpkg.zip` → choose "Full length only" → import completes
  → project appears on `/` with correct screen count. Second run with the same package resumes rather than duplicating.

## Done when
- The real example package (from B02) imports in production after push, with sensible timing; resume works when the tab is closed mid-import.
- Hand-off per `CLAUDE.md`.
