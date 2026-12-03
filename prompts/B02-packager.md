# B02 — Packager CLI (Figma link → `.snagpkg.zip`)

**Model** Opus 5.5 · **Effort** high · **Plan mode ON**.
**Read**: `docs/PACKAGER.md` (all — it is the spec for this prompt), `docs/PACKAGE-FORMAT.md` §1, `shared/package-schema.ts`.
**Requires**: `FIGMA_TOKEN` and `SNAGBOARD_URL` as environment variables of this session (cloud) or in `.env.local`
(local), and network access to `api.figma.com` and the Figma image hosts. Ask the user to add them themselves;
never ask them to paste the token in chat. If the token is missing, build and test everything with the fixture and
the sample package, mark the real run as pending in `PROGRESS.md`, and say how to finish it later.

## Goal
A reliable CLI that turns a Figma page/section link into a valid package that passes the shared zod schema.

## Build
1. `packager/` as TypeScript run with `tsx` from root scripts: `package:scan`, `package:build`, `package:sample`.
   Dependencies: `sharp`, `jszip`, `zod` (shared), `p-limit`, `dotenv`. No Figma SDK needed — plain `fetch`.
2. Modules (each unit-testable, no network inside the pure ones):
   - `figma-url.ts` — parse links (design/file/branch, node-id forms).
   - `figma-client.ts` — `GET` with token, retries/backoff (429/5xx, Retry-After), friendly errors (403/404/401), disk cache in `.packager-cache/<fileKey>/`.
   - `detect.ts` — **pure** detection from a node tree: device width, screens, exclusions with reasons, categories (sections + headings), state labels, order, display names. Exactly the rules in `docs/PACKAGER.md`.
   - `annotations.ts` — **pure** walk of a screen subtree → annotations JSON.
   - `images.ts` — export batches, scale fallback, WebP/PNG rules, thumbnails, dHash.
   - `variants.ts` — candidate pairs + similarity + duplicates (pure given pixel buffers).
   - `zip.ts` — write manifest + files, then validate the result by re-reading it with the shared schema.
   - `cli.ts` — commands, printed summary (table per category: included/excluded counts, pairs with similarity, warnings, output path, size in MB).
3. `scan` writes `packages/<slug>.scan.json` and prints the summary, ending with:
   `Next: review the list, then run npm run package:build -- --scan packages/<slug>.scan.json`.
4. Publishing to the inbox as in `docs/PACKAGER.md` (`@vercel/blob` `put`, multipart), with a `--no-publish` flag.
   Unit-test the info.json shape; the real publish happens in the real run below.
5. `build` refuses to run if the scan file is invalid or if the Figma file's `lastModified` changed since the scan
   (print both dates; `--force` to override).
6. `package:sample` generates `packages/sample.snagpkg.zip` from **synthetic** images (sharp-generated, 3 categories,
   6 screens incl. 1 phone/full pair and 1 duplicate) for e2e tests — no Figma needed. Commit a copy to
   `e2e/fixtures/sample.snagpkg.zip` (small, < 1 MB).
7. Fixtures: run one real scan of the example file (`docs/PACKAGER.md`), save a **trimmed** node tree (no
   images, names/ids/types/boxes/visibility/text styles only) to `packager/fixtures/example-tree.json` for tests.

## Tests (Vitest)
- `figma-url` cases incl. branch and missing node-id.
- `detect` on the fixture reproduces the acceptance numbers in `docs/PACKAGER.md` (screens, categories,
  exclusions, CART ×4 unique names, placeholder screens off, archive skipped).
- `annotations` on a small handmade subtree: hidden nodes skipped, mixed text flagged, colours counted, style names mapped.
- `variants` with synthetic buffers: identical → similarity 1; different → < threshold.
- Zip round-trip validates with the shared schema.

## Real run (do it, with the user watching)
Run scan + build on the example link. Check the variant acceptance pairs. Tune `VARIANT_THRESHOLD` if needed
and record the value + measured similarities in `docs/PACKAGER.md`. Report the package size and time taken.

## Done when
- Tests green; the real example package builds and validates; summary is readable.
- `packages/` and `.packager-cache/` are git-ignored; sample fixture committed.
- Hand-off per `CLAUDE.md`.
