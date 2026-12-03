# B05 — Issues: pins, boxes, threads, statuses

**Model** Opus 5.5 · **Effort** high · **Plan mode ON**.
**Read**: `docs/SPEC.md` §5, §6.2, §2 (permissions), §4 (issues, replies, events), §12.

## Goal
Commenting that is fast, precise and hard to get wrong: click or drag on either image, name the element,
describe, choose severity, save; move/resize later; discuss in a thread; resolve with undo.

## Build
1. **API** (`/api/p/[slug]/issues…`), all zod-validated, `version`-checked, event-logged:
   - `GET` list for project (filters) and for a screen.
   - `POST` create (allocates `number` in a transaction; status `open`, source `human`, `roundCreated = currentRound`).
   - `PATCH /[number]` edit body/element/severity, move/resize (`x,y,w,h`), status change (only allowed
     transitions → else 409), restore. `DELETE /[number]` = soft delete.
   - `POST /[number]/replies`, `DELETE /[number]/replies/[id]` (soft).
   - Suggested issues: `POST /[number]/accept`, `POST /[number]/reject` (any link holder).
2. **Canvas layer** (`IssueLayer`) on both design and build images using B04's coordinate helper:
   tools Comment (`C`, default) / Hand (`H`); click → pin, drag > 8 px → box; draft popover with fields exactly as
   SPEC §6.2; autocomplete from annotations (text boxes containing the point, smallest first; then layer names);
   Cmd/Ctrl+Enter save, Esc cancel, discard confirmation if text was typed; NameGate before first save.
3. **Pins & boxes**: numbered markers coloured by severity/status per SPEC; 4 px drag threshold; boxes resize from
   corners; save on drop with Undo toast; keyboard: Tab through markers via the side-panel list, Enter opens.
   Issues on an older build shot render on that shot only and show the "On an older build shot" note in the list.
4. **Thread popover/panel**: details, edit inline, severity select, Resolve / Won't fix / Reopen, Delete (Undo
   toast 8 s), Copy link (`?issue=12`), replies with reply box. Opening `?issue=12` scrolls/zooms to centre it.
5. **Side panel Issues tab**: list for this screen, filters (Open / All / Mine), counts in tab label.
   Canvas filter All · Open only · Mine.
6. **Optimistic UI** with rollback; 409 → refresh row, toast "Someone else changed this — updated to the latest",
   keep the user's unsaved text.
7. Polling every 10 s for the current screen's issues (and replies of the open thread).

## Tests
- Unit: number allocation under concurrent creates (two transactions), transition rules, coordinate round-trip.
- Playwright: create pin and box on design and build; autocomplete suggests a known text layer from the sample
  annotations; move a pin and undo; resolve and reopen; delete and undo; open via `?issue=` link in a new page;
  conflict: edit the same issue in two pages → second save shows the conflict toast and keeps its text.

## Done when
- Creating an issue takes ≤ 3 interactions after the click (type element, type text, Cmd+Enter).
- No accidental pin moves on click; no lost text on conflicts.
- Hand-off per `CLAUDE.md`.
