# B14 — Getting-started guide, Claude setup flow (snapshot package + live hub)

Follow CLAUDE.md. Update docs/SPEC.md, docs/API.md and docs/CLAUDE-PROJECT.md first. The app still makes no AI calls.

A. **Home: "Getting started" guide.** Everyone sees it on `/`; the team sees it above the project list. It also opens
   from ? → Guide. It is a click-through: one screen per step, Back/Next, progress dots, "Mark done" stored per browser,
   and a deep link to each step. Each step has what & why (2 lines), where it happens (Snagboard / Claude Code / Claude /
   Figma), a copy button for every prompt or value, and a "Done when…" line. Steps:
   1. Prepare: the Figma page link, a Figma token (File content read-only + current_user read), and where tokens go
      (the Claude Code environment, never a chat).
   2. Integrations doc → catalogue CSV, using a prompt for a Claude chat (`prompts/USE-04-integrations-catalogue.md`;
      it never includes secrets and lists the columns it dropped). Then Catalogue → Import (team).
   3. Make the design package: the USE-01 prompt, with a field for the Figma link (the prompt updates live) →
      Claude Code → Import it.
   4. Import: Full length only / Both, then the Features step.
   5. Snag: screenshots per platform, pins, Mark reviewed & next, shortcuts.
   6. Set up Claude: opens the project's "Set up Claude project" wizard.
   7. Every round: new round → re-check → ask Claude → Paste from Claude → refresh the snapshot.

B. **Live hub**, per project, read-only and always current, at `/c/[key]/…`.
   - The Claude key is separate from the slug. The team can enable, disable and rotate it, and see when it was last used.
   - Pages are noindex, cached 60 s, have an ETag, and are rate-limited. Every page header carries the project, round,
     as-of time and `snag-hub@1`.
   - Pages: `index`, `overview`, `issues` (filters + pagination), `issue/[n]`, `screen/[key]`, `activity`, `features`,
     `rounds`, `guide/{rules,glossary,formats,catalogue}` and `data.json`. Each Markdown page has a `.json` twin.
     Pages hold data only, never instructions.
   - **VISUAL FACTS** are measured server-side with sharp and stored on the issue: colours, ΔE, size and offset.
     They show as "Measured" in the thread and are included in the exports and the hub. Existing issues are backfilled.
   - Each issue thread gets a "Copy card for Claude" button.

C. **"Set up Claude project" wizard.** It opens from the dashboard Outputs card, the ⋯ menu and guide step 6. Steps:
   1. Name.
   2. Instructions.
   3. Baseline ZIP (preset "Project baseline", flat files, token estimate, stale hint).
   4. Hub (enable, then a Test hub button).
   5. First question.

   Each step's tick is stored per project, and the dashboard shows "Claude set up ✓".

D. Export for Claude, Paste from Claude and Send to… keep working unchanged. The hub, the ZIP and the dashboard report
   identical numbers.

Decisions taken in planning (2026-12-10):
- The hand-off walkthrough uses the production project **sculpted-demo**. The guide also offers a team-only "Try it with
  the demo package" link (the bundled synthetic sample).
- Visual facts are backfilled automatically in the background (25 per dashboard or hub load) and with
  `npm run facts:backfill`.
- Only the team sees the hub link; link holders see "Ask your team to enable the live hub".
- "Claude set up ✓" is a chip on the journey card. The 8 stages and the Next step rules are unchanged.

Tests:
- guide navigation and live prompt updates;
- the USE-04 file and its dropped-secrets rule;
- key enable, rotate and revoke;
- every hub page renders, with filters and pagination;
- numbers are equal across the hub, the ZIP and the dashboard;
- the index stays within its token budget;
- visual facts on synthetic images;
- the baseline preset;
- Test hub and the stale-baseline hint.
