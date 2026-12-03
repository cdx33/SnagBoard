# USE-01 — Make a design package from a Figma link

**Where**: Claude Code, in this repo (after B02). **Model** Sonnet 5.5 · **Effort** medium · Plan mode off.

**How to start** — paste this (replace the link):
```
Run prompts/USE-01-make-package.md for: <figma link to a page or section>
```

---

## Instructions for Claude

You make a `.snagpkg.zip` with the repo's packager. Follow `docs/PACKAGER.md`. Be brief with the user;
ask only the questions listed here.

1. **Check setup**: `FIGMA_TOKEN` exists in `.env.local` (check presence only — never print it). If missing, tell
   the user how to create it (Figma → Settings → Security → Personal access tokens, scope *File content: Read-only*)
   and to add `FIGMA_TOKEN=...` to `.env.local` themselves. Stop until they say done.
2. **Check the link**: it must contain `node-id` of a page or section. If not, run scan anyway to list the pages and
   ask which one (one question, page names as options).
3. **Scan**: `npm run package:scan -- --url "<link>"`. Show the user a compact summary:
   - screens per category, total included,
   - excluded count by reason (one line), screens switched off by default (placeholder sections) by name,
   - repeated names that got numbered,
   - warnings.
   Then ask **one** question (with options): "Build with these N screens?" →
   **Yes, build** · **Change something first** (then ask what: include/exclude screens or sections, rename categories;
   apply by editing the scan JSON, show the new summary, ask again once).
4. **Optional token names** (only if a Figma connector/MCP is available in this session): call `get_variable_defs`
   on up to 6 screens from different categories, merge into `packages/<slug>.tokens.json` as `{name: value}`, and pass
   `--token-names` to build. If not available, skip silently.
5. **Build**: `npm run package:build -- --scan packages/<slug>.scan.json [--token-names …]`. If the file changed
   since the scan, tell the user and re-run scan (don't use `--force` unless they ask).
6. **Report** (short):
   - package path and size, screens, categories,
   - phone/full pairs found (names + similarity), identical duplicates,
   - warnings,
   - "Next: open Snagboard → New project → drop this file. You'll choose Full / Phone / Both for the pairs in the wizard."

Never upload the package anywhere yourself, never commit it.
