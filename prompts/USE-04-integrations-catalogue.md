# USE-04 — Integrations document → feature catalogue CSV

**Where**: a Claude chat (claude.ai), with the client's launch / integrations spreadsheet attached.
**Model** Sonnet 5.5 · **Effort** medium.
**Then**: Snagboard → **Feature catalogue** (team) → **Import from Excel/CSV** → choose the CSV → check the column
mapping → Preview → Import. The import merges by name and never deletes anything (`docs/PACKAGE-FORMAT.md` §4).

**How to start**: attach the spreadsheet, then paste the prompt below. The Getting started guide on the home page
(step 2) copies the same text.

---

## Prompt

<!-- use-04-prompt:start -->
````text
The attached spreadsheet lists the integrations, modules and features of a mobile app launch. Turn it into a CSV for the Snagboard feature catalogue.

Output exactly one CSV in a ```csv code block, comma-separated, UTF-8, with a header row and these columns in this order:
Name, Kind, Vendor, Match keywords, States to check, Notes

Rules:
- One row per integration, module, feature or flow that will be visible in the app's screens.
- Name: the short name the team uses (e.g. "Recharge", "Gift with purchase"). Unique.
- Kind: one of integration, feature, module, flow (integration = a third-party service).
- Vendor: the provider's name for integrations, else empty.
- Match keywords: words a designer would use in Figma layer or component names for it, separated by ";" (e.g. "recharge; subscription; subscribe and save"). Lower case, no punctuation.
- States to check: the states a tester must see on screen, separated by ";" (e.g. "Not subscribed; Subscribed; Error").
- Notes: one short line of useful context, else empty.
- Quote any cell that contains a comma, quote or line break.
- NEVER include API keys, tokens, secrets, passwords, client IDs, account numbers, login details or any "your details" / credentials columns or values, even if they are in the spreadsheet. Leave them out completely.

After the CSV, write a short list headed "Columns I dropped" that names every column of the spreadsheet you did not use, and why (e.g. "API key — secret", "Owner email — not needed"). Then list any rows you were unsure about.
````
<!-- use-04-prompt:end -->

---

## Notes for the team

- The CSV columns match the catalogue import's column names, so the mapping step guesses them all.
- Check the "Columns I dropped" list before importing, to make sure nothing secret was carried across.
  If a value still looks like a key or password, delete that cell before importing.
- Kind values the import accepts: `feature`, `module`, `flow`, `integration`. Rows with anything else are skipped with a reason.
