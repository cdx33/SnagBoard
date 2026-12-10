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

1. **Check setup**: `FIGMA_TOKEN`, `SNAGBOARD_URL`, `TEAM_PASSCODE` and `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` (plus `R2_JURISDICTION` if the bucket has one) exist as environment variables (or in
   `.env.local`) — check presence only, never print them. If one is missing, tell the user how to add it in the
   Claude Code environment settings (README §3); for the Figma token: Figma → Settings → Security → Personal access
   tokens, scope *File content: Read-only*. Stop until they say done.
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
   since the scan, tell the user and re-run scan (don't use `--force` unless they ask). Add `--comments` to also
   collect Figma comments as design notes (the token needs *File comments: Read*; without it the build warns and goes on).
6. **Report** (short):
   - package path and size, screens, categories,
   - phone/full pairs found (names + similarity), identical duplicates,
   - warnings,
   - the **Import it** link the packager printed ("Open this link, unlock if asked, and you'll choose Full / Phone / Both
     for the pairs in the wizard"). If publishing failed, say why and how to retry.

Publish only to the project's own inbox (the packager uploads to R2 and registers it with the app). Never upload the package anywhere else, never commit it.
