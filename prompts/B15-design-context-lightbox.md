# B15 — Design context from Figma + large image previews everywhere

Follow CLAUDE.md. Update docs/SPEC.md, docs/PACKAGE-FORMAT.md and docs/PACKAGER.md first. The app still makes no AI calls.

A. **Design context** (packager → package → app → Claude)
1. The packager collects a `designContext` per screen. It is additive: the package stays version 1.
   - Section name, category heading and state label (these already exist).
   - Nearby labels: TEXT nodes and frames at the root, within 400 px above the screen's top edge and overlapping its
     x-range, top to bottom. The category heading itself is left out.
   - Notes: instances and frames named like Note, Notes, Annotation or Sticky, and FigJam-style stickies on the canvas,
     whose box overlaps the screen or is within 300 px of it. Their text is collected.
   - Dev Mode annotations on the screen's layers, if the REST API returns them: the label plus the name of the layer
     it is on. Skip silently if absent.
   - Component descriptions for components used on the screen (from the REST components map; non-empty only).
   - Optional, behind `--comments`: Figma comments pinned inside the frame (author, date, text, resolved). This needs
     the token scope `file_comments:read`.
   - Text is trimmed: ≤ 500 chars per item, ≤ 30 items per screen. Each item records its source and nodeId.
2. App:
   - Store the `designContext` per screen. Refresh design data refreshes it.
   - The step view gets a "Design notes" panel or tab, grouped by source, with links to the Figma node.
   - The map and the screen lists show a small "notes" indicator.
3. Feature matching (B11) also matches catalogue keywords against the `designContext` text (labels, notes,
   annotations, component descriptions).
   - This has lower priority than layer and component names.
   - The Features page shows "matched via note: '…'" so people can check the match.
   - States: suggest `statesToCheck` from the state labels found nearby.
4. Claude: include the `designContext` as data only in:
   - Export for Claude (issues.md per screen, and data.json);
   - the hub's `screen/[key].md` and `issue/[n].md` (the screen's notes);
   - the Send to… templates fix-in-cursor and dev-handoff.
5. Tests:
   - a packager fixture with labels, notes, an annotation and a component description;
   - matching via a note;
   - the export and the hub contain the notes.

B. **Large images everywhere**
6. One shared Lightbox component.
   - It opens from ANY screen or issue thumbnail: the import wizard (incl. the Screens and Pairs steps), the map, the
     Features page, dashboard lists, issue cards and history.
   - ← → move through the current set. Zoom: fit, 100 %, + and −. Drag to pan. Esc closes. It never changes the URL.
   - Pairs, and build vs design, open side by side with a toggle.
7. Hover preview: after about 400 ms, a large floating preview in lists and grids. Disabled on touch and while
   dragging.
8. A size control (S/M/L or a slider) on every thumbnail grid, remembered per browser.
9. Accessibility: thumbnails are buttons with alt text, and the Lightbox traps focus.

Tests:
- the Lightbox opens from each surface and navigates;
- the wizard's Screens step can enlarge a screen;
- the size control persists.

Decisions taken in planning (2026-12-10):
- A keyword found only in design notes creates a real whole-screen occurrence, marked "matched via note: '…'". It is
  added only when names didn't already match that feature on that screen.
- Dashboard issue rows get the screen thumbnail with a CSS pin dot. Clicking it opens the issue card (`card.png`) in
  the Lightbox, with a toggle to the screens side by side.
- State labels are suggested on the Features page; the team adds one to the catalogue's States to check with one click.

Hand off as "B15:" and include:
- how to re-make the Sculpted package and run Refresh design data to see the new notes;
- what to try.
