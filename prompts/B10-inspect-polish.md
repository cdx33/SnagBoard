# B10 — Inspect & polish

**Model** Opus 5.5 · **Effort** high · **Plan mode ON** (show the `docs/SPEC.md` diff first).
**Read**: `docs/SPEC.md`, `PROGRESS.md` decisions, `docs/API.md`, `docs/PACKAGE-FORMAT.md`.

## Goal
Give reviewers Figma-style inspect tools on the step view, so comparing design and build is faster and issues carry
exact specs.

## Step 1 — Spec first
Update `docs/SPEC.md` with the rules below (§1 words, §4 data, §6.1 step view, §6.2 issues, §8 dashboard, §9 outputs,
§9.1 templates, §11 shortcut sheet). Show the diff in the plan.

## Features
1. **Hover inspect** on the design image: hovering a text box or named layer from the annotations draws a thin
   outline and fills an **Inspector** card pinned at the top of the side panel — name; font family, style/weight,
   size/line height, letter spacing; colour swatch, hex, token name; copy buttons. The matching Fonts/Colours row
   highlights and scrolls into view. Smallest box under the cursor wins. Off while dragging or drawing; off on touch.
2. **Alt/Option spacing measure**: red lines with labels (design px) to the nearest neighbours above, below, left and
   right, and to the frame edges.
3. **Colour picker** tool (toolbar, key `I`; Esc or `C` returns to Comment).
   - Build: pixel hex next to the expected design colour, with a match/mismatch mark using a documented ΔE threshold.
     Click copies the hex.
   - Design: click copies the hovered element's colour hex. Shift+click copies the spec line,
     e.g. `Gotham Medium 14/14 · #542338`.
   - Every copy shows a toast "Copied #542338 (Cherry Cocoa)" with a swatch; if the clipboard fails, the toast shows
     the value with a manual copy button. The picker never creates comments. Images load with `crossOrigin="anonymous"`.
4. **Overlay alignment**: nudge with arrows (Shift = 10 px), scale with `+`/`-` or a handle, in an **Align** mode.
   Saved per build shot (per platform), with Reset. Pins respect the transform.
5. **Expected specs on issues**: "Expected: …" in the form, stored as `expectedSpecs` JSON, included in exports and
   the Send to… templates.
6. **Optional issue type** chips: Colour, Font, Spacing, Missing, Copy, Layout, Behaviour. Dashboard breakdown and
   type filter; the Jira CSV maps type to a `Component` column.
7. **Thread keyboard**: `1`/`2`/`3` severity, `E` resolve/reopen, `↑`/`↓` previous/next issue. All new keys in the
   `?` sheet; shortcuts never fire while typing.

## Tests
Unit: nearest-neighbour distances, ΔE, overlay transform maths. Playwright: hover Inspector, Alt measure, picker click
copies hex + toast, overlay nudge persists after reload, type chip appears in the export.

## Done when
- SPEC, API, PACKAGE-FORMAT and the send templates are current.
- Migration applied to the dev branch; lint, typecheck, unit (incl. DB) and e2e green.
- Hand-off per `CLAUDE.md` as "B10:".
