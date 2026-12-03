# B04 — Step view, canvas, build shots, specs, navigation

**Model** Opus 5.5 · **Effort** high · **Plan mode ON**.
**Read**: `docs/SPEC.md` §6 (all), §6.1, §11, §12; `docs/PACKAGE-FORMAT.md` (annotations).

## Goal
The core screen: one step per screen with design and build side by side, specs, smooth navigation, and
"open where we left off". No issues yet (B05) — but leave clear layers/slots for pins.

## Build
1. Routes `/p/[slug]` (entry logic exactly as SPEC §6 "Where a project opens") and `/p/[slug]/s/[screenKey]`.
   Server-render project, categories, screen list (light fields) and the current screen; client takes over.
   Unknown screen key → project's not-found state with a link to the first screen.
2. **Top bar**: project name, Category › Screen name + state label chip, `Step 12 / 98`, Prev/Next (←/→),
   Reviewed toggle (`R`; writes `reviewedAt/By`, `screen_reviewed` event), Map button (placeholder until B06),
   Dashboard link, Share (copies current URL, toast "Link copied"), `?` shortcuts sheet.
3. **Canvas** component (`ScreenCanvas`): grey background, padding around images, design and build columns at
   the same display width; zoom (Fit width default, presets, Cmd/Ctrl+wheel, `+ - 0`); pan (scroll, Space+drag,
   Hand tool `H`); **Sync scroll** toggle; **Overlay** mode with opacity slider and Difference toggle.
   Expose a coordinate helper: screen-pixel ↔ normalised (0..1) per target image — B05 relies on it.
4. **Build shots**: drop zone / file picker / paste (Cmd/Ctrl+V anywhere on the step) → client upload to Blob
   (`projects/<id>/build/<screenKey>-<timestamp>.<ext>`, link holders allowed, PNG/JPG/WebP ≤ 15 MB) →
   `POST /api/p/[slug]/s/[key]/build-shots` (records round = currentRound, `build_shot_added` event).
   Aspect-ratio warning as SPEC. "Replace build shot" + "History" popover listing older shots (view only).
   Name gate before first upload.
5. **Specs**: fetch annotations JSON (SWR, cached). Left-margin legend + side-panel Specs tab (fonts, colours,
   counts, names, copy hex). Click a row → highlight matching text boxes on the design. Specs overlay toggle `S`
   with hover tooltip format `Gotham Medium · 14/14 · ls 1 · #3D3935 (Charcoal)`.
6. **Side panel** with tabs Issues (empty state "No issues on this screen yet — click the design to add one",
   wired in B05) and Specs. Collapsible.
7. **Navigation & resume**: save `snag:last:<slug>` on every screen change; resume toast; prefetch next image;
   keep zoom/overlay/sync preferences in localStorage per project.
8. Polling: screen list (reviewed flags, build shots) every 10 s while visible.
9. Narrow screens (< 900 px): single column, design only with a toggle to build, read-only notice.

## Tests
- Unit: entry-point decision function (all branches), coordinate conversions at several zoom levels.
- Playwright (sample package): open project → lands on first screen; next/prev with keys; mark reviewed;
  upload a build shot via file input and via paste; reload → resumes on the same screen; share copies the URL.

## Done when
- A 4000-px-tall screen scrolls smoothly with sync scroll; overlay mode lines up when the build shot has the design's ratio.
- Hand-off per `CLAUDE.md`.
