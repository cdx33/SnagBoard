# Snagboard API

Every endpoint of the app, for scripts, Cursor and Claude Code. The product rules are in `SPEC.md`; the formats
of the files these endpoints produce and accept are in `PACKAGE-FORMAT.md`. The code is the final word: the
route handlers live in `src/app/api/` and `src/app/p/[slug]/brief.md/`, the services in `src/server/services/`.

`<app>` is the app's address, e.g. `https://snagboard-six.vercel.app`; `<slug>` is the 12-character link code of a
project (the part after `/p/`).

## Conventions

### Who can call what

| Level | How | Used for |
|---|---|---|
| **Link** | Nothing but the project slug. | Every `GET` below. |
| **Browser** | `Origin` header equal to the host (browsers do this for you) and, for anything that creates or changes issues, the `snag_name` cookie (the reviewer's display name). | What the web app does as a link holder. Not meant for scripts. |
| **Passcode** | Header `x-snag-passcode: <TEAM_PASSCODE>`. No `Origin` needed. | The **write API** for scripts. Also accepted wherever *Team* is required. |
| **Team** | The `snag_team` cookie (unlocked in the browser) **or** the passcode header. | Project admin, rounds, Jira keys, bulk accept/reject, delete screens. |

Five wrong passcodes from one IP within 10 minutes lock that IP out for the rest of the window (`429`). Parallel
guesses are serialised per IP, so racing requests can't get past the limit.

**Archived projects are read-only.** Every `GET` keeps working (pages, map, exports, brief), but every write
(issues, replies, build shots, reviewed, suggestions, re-check, rounds, Jira keys, screen delete) answers `409` with
"This project is archived — ask your team to restore it." Restore it with `PATCH /api/projects/<id>`
`{ "version", "archived": false }` (team).
Never put the passcode in a URL or commit it; keep it in an environment variable.

### Errors

Every error is JSON, with a status that matches the code:

```json
{ "error": { "code": "unprocessable", "message": "These suggestions are for project \"abc\", not this one (\"xyz\")." } }
```

| Status | `code` | Meaning |
|---|---|---|
| 400 | `bad_request` | Malformed body or query (the message names the field). |
| 401 | `unauthorized` | Team action without the cookie or with a wrong passcode. |
| 403 | `forbidden` | Browser write without a matching `Origin`. |
| 404 | `not_found` | Unknown slug, screen, issue or tile; or the thing was deleted. |
| 409 | `conflict` | Stale `version`, a status change SPEC §5 doesn't allow, the project is still importing, or it is archived (read-only). Issue conflicts carry the current row in `error.latest`. |
| 413 | `payload_too_large` | Body too big: 64 KB for most JSON bodies, 1 MB for `POST …/suggestions` and `POST /api/projects`, 2.5 MB for an import screen batch. The real byte count is checked, not only `Content-Length`. |
| 422 | `unprocessable` | Valid JSON that can't be applied (missing name, nothing to add, wrong project). |
| 429 | `rate_limited` | Too many wrong passcodes, or more than 120 Claude hub requests per minute on one key (`Retry-After` says when to try again). |
| 500 | `internal` / `not_configured` | Server problem, or missing environment variables. |

### Filters (exports, brief, issue list)

All of these are optional query parameters and combine with AND:

| Parameter | Values | Default |
|---|---|---|
| `status` | comma list of `open`, `resolved`, `wont_fix` (`suggested` only on the issue list), or `all` | exports: `open` · issue list: every status |
| `severity` | comma list of `P1`, `P2`, `P3` | any |
| `type` | comma list of `colour`, `font`, `spacing`, `missing`, `copy`, `layout`, `behaviour`; `none` = issues without a type | any |
| `category` | category key, e.g. `c5` | any |
| `round` | round the issue was created in | any |
| `source` | `human` or `claude` | any |
| `hasJira` | `true` / `false` | any |
| `screen` | screen key, e.g. `101-530` (issue list, exports and brief) | any |
| `platform` | `ios` or `android`: issues on that platform; `status` then matches **that platform's** status | any (an issue matches if any platform does) |
| `assignee` | a name (case-insensitive, exact) | anyone |
| `feature` | comma list of feature keys (`gwp,recharge`); `none` = issues without a feature | any |
| `numbers` | comma list of issue numbers (a selection, or what a Send copied) | any |
| `confirmed` | `true` / `false`: severity confirmed by a person (issue list only) | any |

**Suggested issues are never exported** (`status=all` means open + resolved + won't fix; `status=suggested`
gives an empty export). They only appear in the "Suggested" counter and on the issue list.

---

## Outputs (all `GET`, link level)

Exports are always fresh (`Cache-Control: no-store`). Links inside them are absolute and use the address you called.

### `GET /api/p/<slug>/export.md`
Markdown snag report (`snag-report@10`, format in `PACKAGE-FORMAT.md` §2). Ordered by category, screen position,
issue number. "Expected (from Figma)" is the Expected a person attached to the issue; "Expected (unconfirmed)" is one
attached automatically before B17 and not confirmed yet; no attachment = no Expected line (B17). Hidden duplicate
screens are listed once after the header and their issues are left out. "Type" and "Feature" appear when the issue has one;
"Duplicate of" / "Duplicates" when the issue is or has duplicates. The header's counts leave duplicates out.

```bash
curl "<app>/api/p/<slug>/export.md?status=open&severity=P1,P2"
```

Response `200 text/markdown`, begins:

```markdown
# Snag report — Sample app — App Design
- Project: <app>/p/<slug>
- Figma: https://www.figma.com/design/FILE/?node-id=100-1
- Exported: 2026-12-03 14:20 UTC · Round 2 · Filter: status=open · severity=P1,P2
- Counts: 31 open (P1 4 · P2 19 · P3 8)

<!-- snag-report@10 -->
```

### `GET /api/p/<slug>/export.csv`
Jira CSV import file, UTF-8 **with BOM**, CRLF line ends, delivered as a download (`snag-issues-<slug>.csv`).
Duplicates are left out (one ticket per real problem). Columns, in order: `Summary, Description, Priority, Component, Labels, Labels, Labels, Labels, Snag ID, Platform, Feature, Screen, Figma link, Snag link, Image link`.

- `Priority`: P1 → High, P2 → Medium, P3 → Low.
- `Component`: the issue type label (`Colour`, `Font`, `Spacing`, `Missing`, `Copy`, `Layout`, `Behaviour`), empty when none.
- `Labels` ×4: `snag-<slug>-<number>`, then `ios` and `android` (empty when the issue isn't on it), then
  `feature-<key>` (empty when the issue has no feature). Jira imports repeated `Labels` columns as several labels.
- `Feature`: the linked feature's name, empty when none.
- `Platform`: `iOS`, `Android` or `iOS, Android`. The description lists each platform's status.
- `Snag ID`: `SNAG-<number>`. `Image link` is the issue's `crop.png`.
- `Description` is plain text and starts with `Element: …`; cells that would start with `= + - @` get a leading `'`.

**Import it into Jira:** Jira → *Settings → System → External System Import → CSV* (or *Create → Import issues* in
team-managed projects) → choose the file → pick the project → map `Summary → Summary`, `Description → Description`,
`Priority → Priority`, `Component → Component/s`, `Labels → Labels`; map the other columns to custom fields or leave them unmapped.
Afterwards paste the new issue keys back with *Paste from Claude* / *Paste Jira keys* (or `POST …/jira-keys`).

### `GET /api/p/<slug>/export.json`
Everything as `snag-export@9` (zod schema: `shared/export-schema.ts`): `project`, whole-project `counts`,
`categories`, **all** `screens` (image / thumb / annotations URLs, current build shot, compare tile URLs), the
filtered `issues` with replies, links and the "expected" specs, and the project's `features` (status and states per
platform, screens, open issues). `@9` adds issues' `proposalUrl` (the Venn proposal review link or `null`, B19). `@8` adds issues' `expectedConfirmed` and `autoData` (`{expected?, feature?}` or `null`) and a top-level `hiddenScreens[]` (hidden duplicate screens: `{key, displayName, duplicateOf, duplicateOfName, note, markedAt, markedBy, stepUrl}`; their issues are left out). `@7` adds issues' `element` (the picked design node with its spec "from Figma", or `null`) and `links.figmaNode`. `@6` adds issues' `visualFacts` (SPEC §9.4, `null` for design-side or not yet measured). `@5` added issues' `duplicateOf` (number or `null`) and `duplicates` (numbers). `@4` adds issues' `feature` (`{key, name, kind}` or `null`) and `features[]`. `@3` added issues' `type` and `expectedSpecs`. `@2` added project `platforms`, screens' build shot and
reviewed **per platform**, issues' `platforms[]` (status, resolved, last confirmed round), `assignee`, `lastSentAt`,
`lastSentTo`, and counts per platform.

```bash
curl "<app>/api/p/<slug>/export.json?status=all" | jq '.counts, (.issues | length)'
```

### `GET /api/p/<slug>/features.md`
Feature checklist (`snag-features@1`, `PACKAGE-FORMAT.md` §2.3): coverage per platform, then per kind and feature the
status and states per platform, screens, open issues, assignee and notes. Takes no filters.

### `GET /p/<slug>/brief.md`
Data-only Markdown brief for AI tools: project facts, counts, a short "About this data" note, then per category and
screen: step URL, design image, build shot, compare tile URLs, annotations URL and the screen's issues (one line
each). It never contains instructions for the reader. Takes the same filters (default `status=open`).

### `GET /api/p/<slug>/issues/<number>/crop.png`
The issue's area of its target image — the box, or 600 × 600 **design** pixels around a pin — plus 40 image-px
padding (boxes under 200 px are widened for context), with the pin/box drawn in the severity colour
(P1 red, P2 amber, P3 blue). Output is at most 1600 px on a side. Headers `Cache-Control: public, no-cache` and an
`ETag` that changes with the issue's `version`, so a moved or edited issue never shows an old crop and an unchanged
one costs only a `304`. `404` when the issue or its build shot is gone. `?platform=ios|android` crops the issue as
placed on that platform's build shot (default: the issue's first platform).

### `GET /api/p/<slug>/s/<screenKey>/compare.png?tile=N`
Design (left) and **current** build shot (right) side by side, 600 px each (1200 px wide), sliced into tiles of at
most 1600 px height; `tile` is 1-based (default 1). Header `X-Tile-Count` says how many tiles there are. Without a
build shot the right half is a grey placeholder labelled "NO BUILD SHOT". A shorter column is padded with grey.
`400` for a bad `tile`, `404` for a tile past the end. Header `Cache-Control: public, max-age=300`.
`?platform=ios|android` picks that platform's current build shot (default: the project's first platform).

### Export for Claude (SPEC §9.2, format in `PACKAGE-FORMAT.md` §5)
All link level and data only. Scope = the filters above (default `status=open`); options:
`mode=full|compact|since_last|since` (default `full`), `since=<ISO date>` or `sinceRound=<N>` (with `mode=since`),
`cards=0` (no issue cards), `screens=1` (full screens; ignored in Compact), `layout=flat` (every file at the top of the
ZIP, cards named `SNAG-<n>.png`). `preset=baseline` = **Project baseline** (`status=open`, Full, cards for every open
issue, no screens, flat; other options are ignored; starting the ZIP records the project's baseline). A bad option is a `400`.

| Path | What |
|---|---|
| `GET /api/p/<slug>/claude/estimate?<filters>&<options>` | `{ estimate: {tokens, bytes, cards, screenFiles, screens, issues, warnings[]}, text, since, note, lastClaudeExportAt }` — what the dialog shows ("≈ 38,000 tokens · 24 issue cards · 0 screens · ≈ 7 MB"). |
| `GET /api/p/<slug>/claude.zip?<filters>&<options>` | The ZIP, streamed (`snagboard-<project>-<yyyymmdd-hhmm>.zip`; `…-baseline-…` with `preset=baseline`): text files first, then cards, then screen files. Sets the project's `lastClaudeExportAt` (not on archived projects); `preset=baseline` also records the project's baseline (time, name, round, newest issue number). The estimate with `preset=baseline` adds `files`: the flat list to upload. |
| `GET /p/<slug>/claude.md?<filters>` | **Live link**: README + overview + compact issues + the last 7 days of activity, absolute `card.png` URLs, no screen images. `Cache-Control: public, max-age=60`. |
| `GET /api/p/<slug>/claude.json?<filters>` | The live link as `snag-claude-export@1` JSON (zod: `shared/claude-export-schema.ts`). Cached 60 s. |
| `GET /api/p/<slug>/issues/<number>/card.png?platform=ios\|android` | The issue card: design crop and build crop side by side, marker on both, caption. `ETag` + `304`. |

```bash
curl -o snag.zip "<app>/api/p/<slug>/claude.zip?status=all&mode=since&sinceRound=2"
curl "<app>/p/<slug>/claude.md?platform=ios"
```

### Claude hub (SPEC §9.3, format `snag-hub@1`, page formats in `PACKAGE-FORMAT.md` §7)
Read-only pages for Claude at `<app>/c/<key>/…`. The **key** is the project's Claude key (team: Set up Claude project →
Connect the live hub), not the slug; no cookies, no passcode. Unknown or disabled key → `404`. 120 requests per minute
per key → `429` with `Retry-After`. Headers: `X-Robots-Tag: noindex, nofollow`, `Cache-Control: public, max-age=60`,
`ETag` (send `If-None-Match` → `304`). Every `.md` path also answers as `.json`: `{ "format": "snag-hub@1", "page",
"project": {name, round, platforms}, "asOf", "data" }`.

| Path | What |
|---|---|
| `GET /c/<key>/index.md` | Snapshot, headline numbers, journey stage + Next step, map of every page with "use when…" and ready-made URLs. Under ~10k tokens. |
| `GET /c/<key>/overview.md` | Every dashboard number (stats service). |
| `GET /c/<key>/issues.md?<filters>&since=<yyyy-mm-dd\|round-N>&page=N` | One line per issue with its link. Filters as above (`platform, severity, status, type, feature, category, round, screen, assignee, hasJira`; default `status=open`) plus `since` (created or changed since). ~8k tokens per page; the page says "Page 2 of 3" with previous/next URLs. `404` for a page past the end. |
| `GET /c/<key>/issue/<n>.md` | One issue in full: statuses per platform, Expected, Measured, replies, timeline, Figma / Snagboard / card URLs. `404` for suggested, deleted or duplicate-less unknown numbers. |
| `GET /c/<key>/screen/<screenKey>.md` | One screen: per-platform status, build shots, its issues. |
| `GET /c/<key>/activity.md?since=<yyyy-mm-dd\|round-N>&page=N` | Events newest first (default: last 7 days). |
| `GET /c/<key>/features.md` · `rounds.md` | Feature checklist (`snag-features@1`) · per-round numbers and re-check progress. |
| `GET /c/<key>/guide/rules.md` · `guide/glossary.md` · `guide/formats.md` · `guide/catalogue.md` | Data dictionary · terms · `snag-changes@1` / `snag-suggestions@1` with examples · active feature catalogue (secrets redacted). |
| `GET /c/<key>/data.json` | Same schema as the ZIP's data.json (`snag-claude-export@1`, `scope.mode = "hub"`): all open issues, cards as URLs. |

```bash
curl "<app>/c/<key>/issues.md?severity=P1&platform=android"
curl "<app>/c/<key>/issue/12.json"
```

### Claude setup (SPEC §8.7)

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/p/<slug>/claude-hub` | Link | `{ "isTeam", "project": {name, slug, round, platforms}, "enabled", "url" (team only, else null), "keyCreatedAt", "lastUsedAt", "steps": {step: {by, at}}, "baseline", "newSinceBaseline", "stale" }`. Not cached. |
| `POST /api/p/<slug>/claude-hub` | Team | `{ "action": "enable" \| "disable" \| "rotate" }`. Enable creates a key the first time (then reuses it); rotate makes a new one (the old URL answers `404`). Returns the same JSON as `GET`. |
| `POST /api/p/<slug>/claude-hub/test` | Team | Test hub: loads `robots.txt` and the hub index from the server as `Claude-User` (non-browser user agent). `{ "ok", "message" }`; says when robots.txt or a bot rule would block Claude. |
| `POST /api/p/<slug>/claude-hub/steps` | Browser (or passcode) | Tick a wizard step: `{ "step": "project"\|"instructions"\|"baseline"\|"hub"\|"question", "done": true\|false }`. Allowed on archived projects. |

### `GET /api/p/<slug>/send?template=<id>&onlyNew=true|false&<filters>`
Link level. What **Send to… → Copy** gives: `{ "template", "onlyNew", "text", "numbers" }` (`no-store`). `text` is the
template's instructions (`prompts/send/<id>.md`), a `---` line, then the data (`snag-report@10`, `snag-features@1` for
`feature-checklist` (filters don't apply), the live link's Markdown for `claude-project-update` and `triage`, or the
JSON export). `fix-with-venn-proposal` is different: `text` is the finished task(s) (`snag-tasks@8`, SPEC §9.1) with the
template's wording filled in, and these extra parameters apply: `vennPlatform=auto|ios|android|both` (auto = each
issue's open platforms), `figma=1`, `issueLink=1`, `compare=<store>,<store>`, `submit=1`, `store=<key>` (overrides the
project's Venn store; an invalid key gives `400`). The response then also has `platforms` (per issue) and `venn`
(`{projectId, version, store, compareStores, platforms, team, issues}`) for the dialog. Handoff templates
(`create-jira`, `fix-with-venn-proposal`, `dev-handoff`) leave duplicates out.
`groupByFeature=true` (dev-handoff) adds one line asking to group the work by feature instead of by screen. `numbers` are the issues in it. With `onlyNew=true` an issue whose `lastSentTo`
is this template and that has no edit, move, status change or reply since `lastSentAt` is left out.
`GET /api/p/<slug>/send/templates` lists the templates (`id, title, description, data, track, onlyNew, groupByFeature, expects`); `expects` is a list of
`send` (the data Copy adds), `zip` (an Export for Claude ZIP) and `live` (the live link).

### `GET /api/p/<slug>/venn.zip?<filters>&<venn options>`
Link level. Fix with Venn proposal → Download for several issues (SPEC §9.1): a ZIP `snag-venn-<slug>-<yyyymmdd>.zip`
with `tasks.md` (the batch task, `snag-tasks@8`, same options as `send` above, duplicates left out) and the issue
card per issue and task platform — `SNAG-<n>.png`, or `SNAG-<n>-ios.png` + `SNAG-<n>-android.png` when a task covers
both — at most 50 issues. Header `x-snag-numbers` lists the issues in it. Records nothing: the app posts to
`/sends` after the download starts.

### `GET /api/p/<slug>/cursor-rules.mdc`
Link level. The Cursor rules file `snagboard.mdc` (SPEC §9.5) as an attachment; the page `/p/<slug>/cursor-rules`
shows it with Copy, Download and install steps.

### `POST /api/p/<slug>/sends`
Browser (or passcode). Records a send: `{ "template", "numbers": [1, 2] }` (1–1000 numbers). Only the handoff templates
(`create-jira`, `fix-with-venn-proposal`, `dev-handoff`; old sends may say `fix-in-cursor`) record anything: `lastSentAt`/`lastSentTo` on those issues (not an
edit: `version` stays) and one `issues_sent` event. `{ "recorded": 2 }`.

---

## Suggestions (Claude → Snagboard)

### `POST /api/p/<slug>/suggestions`
Auth: **Browser** (the paste dialog) **or Passcode**. Body: `snag-suggestions@1` (`PACKAGE-FORMAT.md` §3).
Every valid suggestion is created as an issue with `status: "suggested"`, `source: "claude"`, author `Claude`, in the
current round. They are **not counted** until a person accepts them. Anything that can't be used is listed in
`skipped` and left out — nothing is guessed:

- an unknown `screenKey`;
- `target: "build"` on a screen that has no build shot yet;
- a box that leaves the image; a field that fails validation (the message starts with the field name).

`?dryRun=1` checks and returns the preview `rows` without writing anything (what the dialog shows first).

```bash
curl -X POST "<app>/api/p/<slug>/suggestions" \
  -H "x-snag-passcode: $TEAM_PASSCODE" -H "content-type: application/json" \
  -d '{
    "format": "snag-suggestions@1",
    "project": "<slug>",
    "suggestions": [
      { "screenKey": "101-530", "target": "design", "shape": "pin", "x": 0.41, "y": 0.12,
        "elementName": "Price", "body": "Price is black; design uses Cherry Cocoa.", "severity": "P2" },
      { "screenKey": "999-9", "target": "design", "shape": "pin", "x": 0.5, "y": 0.5,
        "elementName": "Ghost", "body": "Unknown screen" }
    ]
  }'
```

`201`:

```json
{
  "created": [ { "number": 31, "status": "suggested", "source": "claude", "screenKey": "101-530", "version": 1, "…": "…" } ],
  "skipped": [ { "index": 1, "ok": false, "error": "Screen 999-9 isn't in this project.", "screenKey": "999-9", "…": "…" } ]
}
```

Errors: `400` wrong envelope (format, empty list, more than 200); `422` the paste names another project, or **none** of
the suggestions can be added (`error.skipped` lists why); `401`/`403`/`429` as above.

### `POST /api/p/<slug>/changes` (`snag-changes@1`)
What **Paste from Claude** uses for a `snag-changes@1` block (`PACKAGE-FORMAT.md` §6). Auth: **Browser or Passcode**;
rows that change an existing issue (severity, type, assignee, duplicateOf, jiraKey, status) need **Team** (cookie or
passcode); `new` rows (suggestions) need only the link. Body limit 1 MB.

- `?dryRun=1` → `{ "note", "rows": [ {id, index, issue, field, platform, label, from, to, warning, needsTeam, where} ], "team", "versions": {"12": 3} }`.
  Nothing is written. A row with a `warning` is skipped on Apply.
- Without `dryRun` it applies: the same JSON, optionally with `"apply": ["0:severity", "3:new", …]` (row ids from the
  preview; default = every row that can apply) and the preview's `"versions"`. Field changes are all-or-nothing: if an issue changed since the
  preview, `409` and nothing is applied. A field row without team → `403`. `201`:

```json
{ "batch": "6f1c…", "applied": 3, "issues": [12, 14, 16], "created": [31], "note": "Triage of round 2" }
```

Every change is logged as a normal event with `source: "claude"`, the `batch` id and the `note`, plus one
`changes_applied` summary.

```bash
curl -X POST "<app>/api/p/<slug>/changes?dryRun=1" -H "x-snag-passcode: $TEAM_PASSCODE" \
  -H "content-type: application/json" \
  -d '{"format":"snag-changes@1","project":"<slug>","note":"Triage","changes":[{"issue":14,"set":{"duplicateOf":12}}]}'
```

### `POST /api/p/<slug>/changes/undo`
`{ "batch": "<id>" }` — undoes one batch: each field that still has the value the batch set goes back; the batch's new
suggestions that are still untouched are rejected. Same permissions as applying. `404` unknown batch, `409` already
undone. `200 { "batch", "reverted": 3, "rejected": 1, "skipped": ["SNAG-14 severity changed since"] }`.

### `POST /api/p/<slug>/issues/<number>/accept` · `POST …/reject`
Auth: Browser. Body `{ "version": 1 }`. Accept moves `suggested → open`; reject soft-deletes the suggestion.
`409` if it was already decided (the response carries the current row).

### `POST /api/p/<slug>/s/<screenKey>/accept-suggestions` · `POST …/reject-suggestions`
Auth: **Team**. Accepts (→ `open`) or rejects (soft delete) every suggested issue on the screen at once. No body (or
`{}`). Response `{ "accepted": [31, 32] }` / `{ "rejected": [31, 32] }` (issue numbers).

**Undo** (the 8 s toast): the same route with `{ "undo": [31, 32] }` puts those issues back to `suggested`. Only
issues that are still exactly as the bulk action left them are touched (accepted ones still open, rejected ones still
deleted); human issues never are. Response `{ "restored": [31, 32] }`.

---

## Issues

| Method and path | Auth | What it does |
|---|---|---|
| `GET /api/p/<slug>/issues` | Link | List with the filters above. `{ "issues": [ … ] }`, ordered by number. |
| `GET /api/p/<slug>/issues/<number>` | Link | One issue and its replies: `{ "issue": …, "replies": [ … ] }`. |
| `POST /api/p/<slug>/issues` | Browser + name | Create an `open` issue (`screenKey, target, buildShotId?, shape, x, y, w?, h?, elementName, body, severity, platform?, type?, expectedSpecs?, element?, featureId?`). `featureId` is an active catalogue feature's id (`422` otherwise); linking one sets the feature's status to Has issues on the issue's platform when it was Not checked or Works. `platform` is required when the project checks both platforms. `type` is optional (`null` = none); `expectedSpecs` is the annotated element the issue was created over (`{kind: "text", nodeId, name, box, font, color, colorName, styleName}` or `{kind: "layer", nodeId, name, box}`, frame px). `element` (B16, SPEC §4) is the picked design node `{v: 1, source: hover|picker|alignment|custom, nodeId, name, path, type, kind, box, componentName?, variant?, spec, parent?, approx?}`; with a `nodeId` the server derives `expectedSpecs` from it. `201 { "issue": … }`. |
| `PATCH /api/p/<slug>/issues/<number>` | Browser **or Passcode** | Change an issue — see below. |
| `DELETE /api/p/<slug>/issues/<number>` | Browser | Soft delete `{ "version" }` (undo = PATCH `{ "version", "restore": true }`). |
| `POST /api/p/<slug>/issues/<number>/replies` | Browser + name | `{ "body" }`. `DELETE`/`PATCH {restore:true}` on `…/replies/<id>` undo it. |
| `POST /api/p/<slug>/issues/<number>/still-there` | Browser | Re-check: `{ "version", "platform"? }` sets that platform's `lastConfirmedRound` to the current round. |
| `POST /api/p/<slug>/issues/confirm-severity` | Browser | Confirm the severity of a selection `{ "numbers": [12, 13] }` (at most 500). Skips suggested, deleted and already confirmed issues. `200 { "confirmed": [12] }`. |
| `GET /api/p/<slug>/issues/<number>/timeline` | Link | The thread's Progress steps, built from events: `{ "steps": [ { "kind": "logged"\|"accepted"\|"sent"\|"jira"\|"confirmed"\|"fixed"\|"verified"\|"wont_fix"\|"reopened"\|"still_there", "at", "by", "round", "platform"?, "text" } ] }`. |

### `PATCH /api/p/<slug>/issues/<number>`
Body fields, all optional but at least one: `elementName`, `body`, `severity` (`P1|P2|P3`), `geometry`
(`{x,y,w,h}`), `status` (`open|resolved|wont_fix`; allowed moves are in SPEC §5), `restore: true`, `jiraKey`, `proposalUrl`,
`alsoOn` / `removeFrom` (`ios|android`; an issue keeps at least one platform), `assignee` (2–40 chars, `null` clears),
`type` (`colour|font|spacing|missing|copy|layout|behaviour`, `null` clears), `element` (B16 retarget: the new element or
`null`; `expectedSpecs` follows it, logged as `issue_edited`), `featureId` (catalogue feature id, `null` unlinks),
`duplicateOf` (the original's number, `null` clears; the original must exist, not be suggested or deleted, and not be
a duplicate itself; an issue that has duplicates can't become one — `422` with the reason),
`severityConfirmed: true` (marks the severity as confirmed by a person; the web app sends it with every severity change
and with Confirm severity). A `severity` change **without** `severityConfirmed: true` — e.g. from a script or Claude —
leaves the severity unconfirmed (SPEC §4). Issue JSON carries `severityConfirmed` and `progress`
(`{ "fixed": ["ios"], "verified": [] }`); neither is part of the exports.

- **`platform`** scopes `status` and `geometry` to one platform. Without it, `status` applies to every platform of the
  issue where the move is allowed. `geometry` + `platform` + `buildShotId` on a build issue's other platform moves the
  pin there only (SPEC §6.2).

- **`version` is required** (the issue's current `version`), **except** when the body only sets `jiraKey` and/or `proposalUrl`.
  A stale `version` gives `409` with `error.latest`.
- **`jiraKey`** is team only (passcode header or team cookie), upper-cased and checked (`ABC-123`); `null` clears it.
  A link holder gets `401`.
- **`proposalUrl`** (B19): the Venn proposal's https review link (≤ 500 chars). Anyone with the link can set it;
  clearing it (`null`) is team only (a link holder gets `401`). Logged as `proposals_linked`.
- With the passcode header, no `Origin` is needed. Events are logged as by `api`.

```bash
# Set a Jira key (no version needed)
curl -X PATCH "<app>/api/p/<slug>/issues/12" -H "x-snag-passcode: $TEAM_PASSCODE" \
  -H "content-type: application/json" -d '{"jiraKey":"ABC-123"}'

# Resolve it (version needed)
curl -X PATCH "<app>/api/p/<slug>/issues/12" -H "x-snag-passcode: $TEAM_PASSCODE" \
  -H "content-type: application/json" -d '{"version":3,"status":"resolved"}'
```

Response `200 { "issue": { "number": 12, "jiraKey": "ABC-123", "version": 4, "…": "…" } }`.

### `POST /api/p/<slug>/jira-keys`
Auth: **Team** (cookie or passcode). Sets or clears many Jira keys at once — what Paste from Claude uses for Jira-key lines.
Body `{ "keys": { "12": "ABC-123", "13": null } }` (`null` clears; at most 500). Issue numbers that don't exist
come back in `missing` and are skipped.

```json
{ "updated": [ { "number": 12, "jiraKey": "ABC-123" } ], "missing": [99] }
```

### `POST /api/p/<slug>/proposal-links`
Auth: **Browser** (anyone with the link, with a name) **or Passcode**. Sets many proposal links at once — what Paste from
Claude uses for `SNAG-n → proposal <url>` lines (B19). Body `{ "links": { "12": "https://…", "14": "https://…" } }`
(https only; 1–1000). Unchanged links are skipped; unknown numbers come back in `missing`. One `proposals_linked` event.

```json
{ "updated": [ { "number": 12, "proposalUrl": "https://…" } ], "unchanged": [14], "missing": [99] }
```

---

## Features (SPEC §8.1–8.3)

| Method and path | Auth | What it does |
|---|---|---|
| `GET /api/p/<slug>/features` | Link | The checklist: `{ features, occurrences, issues, options, detection }` (polled; ETag). |
| `POST /api/p/<slug>/features` | Browser | Add a catalogue feature to the project `{ "featureId" }`. Returns the checklist. |
| `PATCH /api/p/<slug>/features/<featureId>` | Browser | `{ platform, status }` (`not_checked`, `works`, `has_issues`, `not_in_build`, `out_of_scope`) · `{ platform, state, checked }` (tick a state; `422` for an unknown state) — both idempotent, last write wins · `{ version, notes?, assignee? }` (`409` with `latest` when stale). |
| `POST /api/p/<slug>/features/occurrences` | Browser | Attach a feature to a screen (whole screen, `source: manual`) `{ featureId, screenKey }`. Idempotent. |
| `DELETE /api/p/<slug>/features/occurrences/<id>` | Browser | Remove a manual occurrence (`404` for detected ones). |
| `POST /api/p/<slug>/features/detect` | Team | Re-detect: replaces detected occurrences, keeps statuses, ticks, notes and manual ones. Returns the summary. |
| `GET /api/p/<slug>/features/unmapped` | Team | Component names on this project's screens that match no feature and aren't ignored (reads every annotations file). |
| `POST /api/p/<slug>/design-data` | Team | Refresh design data: `{ screens: [{ key, annotationsUrl, imageUrl?, …, thumbUrl?, designContext? }] }` (`designContext`: the package's design notes for the screen, or null) with URLs uploaded under this project's storage prefix (`projects/<id>/<kind>/<key>.r<ms>.<ext>`, uploaded through `POST /api/uploads` like import files). Updates matching screens only, then re-detects. Issues, build shots and reviews are untouched. |
| `GET` · `POST /api/catalogue` | Team | The feature catalogue (seeded on first use) and ignored names · create a feature `{ name, kind?, vendor?, matchRules?, statesToCheck?, notes? }`. |
| `PATCH /api/catalogue/<id>` | Team | Edit `{ version, …fields }` (`409` with `latest`), deactivate with `active: false`, or `{ addRule }` (Map to existing: adds an exact name), or `{ addState }` (From the design: appends a state to States to check; no-op if present, any case). |
| `POST /api/catalogue/import` | Team | Excel/CSV import (parsed in the browser): `{ rows, skipped, dryRun }` → the merge plan (`create`, `update`, `unchanged`, `skipped`); without `dryRun` it is applied. Never deletes or deactivates. |
| `GET /api/catalogue/export.json` | Team | The catalogue as `snag-catalogue@1` (download). |
| `GET` · `POST` · `DELETE /api/catalogue/ignored` | Team | Component names detection ignores everywhere: `{ name }`. |

---

## Everything else (used by the web app)

These exist for the UI. They are stable enough to script against but are not part of the "outputs" contract.

**Polling and ETags.** The `GET`s the app polls every 10 s (`screens`, `map`, `recheck`, `revision`, `journey`, the issue list and
one issue) send a weak `ETag` built from a cheap project fingerprint (newest change and live counts of issues,
screens, replies, build shots and events) plus `Cache-Control: private, no-cache`. Send it back as `If-None-Match` and
you get an empty `304` while nothing in the project changed. Browsers do this by themselves.

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | Link (team gets DB and storage checks) | Health: `{ "ok" }`; for the team `{ "ok", "db", "storage" }` (`503` if one fails). |
| `POST /api/auth/unlock` · `POST /api/auth/lock` | Browser | Team passcode → cookie / remove the cookie. |
| `GET /api/p/<slug>/design-notes` | Link | The project's shared component notes (component descriptions identical on 2+ screens): `{ shared: [{ id, componentName, text, nodeId, screenKeys }] }` (step Notes tab). |
| `GET /api/p/<slug>/screens` | Link | Light screen list with current build shots (the step view polls it). |
| `GET /api/p/<slug>/map` | Link | Compact data for the Map modal (`?platform=`). |
| `GET /api/p/<slug>/recheck` | Link | Re-check progress and the screens still waiting (`?platform=`). |
| `GET /api/p/<slug>/revision` | Link | `{ "revision": "…" }` — the project fingerprint; the dashboard re-renders only when it changes. |
| `GET /api/p/<slug>/journey` | Link | The project journey and Next step (SPEC §8.4): `{ "journey": { "stages": [ { "id", "title", "status": "done"\|"current"\|"todo"\|"skipped", "reason", "detail"?, "optional"?, "actions": [ … ] } ], "current", "index", "done", "ready", "round" }, "next": { "id", "sentence", "primary", "secondary" } }`. ETag'd like the other polled routes. |
| `POST /api/p/<slug>/journey` | Browser + name | Set or undo a mark: `{ "mark": "features_skipped"\|"features_done"\|"handed_off", "undo"?: true }`. `handed_off` is for the current round. Logged as `journey_marked` (an undo logs one with `undo: true`). Returns `{ "marks": { "featuresSkipped"?, "featuresDone"?, "handedOff"? } }`. |
| `GET /api/p/<slug>/activity?limit=20&before=<iso>` | Link | Recent activity, grouped (SPEC §8): `{ "groups": [ { "key", "at", "by", "text", "count", "href" } ], "next": "<iso>" \| null }`; pass `next` as `before` for older ones. |
| `GET /docs/claude-project.md` | Public | `docs/CLAUDE-PROJECT.md` as plain Markdown (linked from the guide). |
| `DELETE /api/p/<slug>/s/<key>` | Team | Soft-delete a screen: it and its issues drop out of steps, map, counts and exports. `{ "key", "issueCount", "firstPassCompletedAt" }` (deleting the last unreviewed screen completes the first pass). |
| `POST /api/p/<slug>/s/<key>/restore` | Team | Undo a screen delete. `404` if the screen isn't deleted. |
| `GET /api/p/<slug>/s/<key>/duplicate-candidates` | Link | Mark screen as duplicate dialog (SPEC §6.3): `{ candidates: [{ key, displayName, stateLabel, categoryName, thumbUrl, thumbW, thumbH, reason: "name"\|"category"\|"image"\|null }], issues: [{ number, elementName, target }] }` — suggested first (same name, same category, similar image hash), then project order. |
| `POST /api/p/<slug>/s/<key>/duplicate` | Browser | Hide a screen as a duplicate: `{ "original": "<screen key>", "note"?: "…" (≤ 500), "moveIssues": true }`. Moves its live issues to the original (same positions; build issues onto the original's current shot, or a copy of theirs when it has none). `{ key, original: { key, name }, moved: [numbers], kept, copiedShots, firstPassCompletedAt }`. `409` when the original is the screen itself, deleted, hidden, or the screen has hidden duplicates of its own. Logs `screen_duplicate_marked` and `issue_moved` per issue. |
| `POST /api/p/<slug>/s/<key>/unhide` | Browser | Show a hidden duplicate again: `{ "undoMove": false }`. `undoMove: true` (the Undo toast) also moves back the issues unchanged since the move and removes shots copied for them. `{ key, movedBack: [numbers] }`. Logs `screen_duplicate_cleared`. |
| `GET /api/p/<slug>/hidden-screens` | Link | Screens hidden as duplicates: `{ hidden: [{ key, displayName, stateLabel, thumbUrl, duplicateOf, duplicateOfName, note, markedAt, markedBy, issueCount }] }`. |
| `GET` · `POST /api/p/<slug>/s/<key>/build-shots` | Link · Browser | Build shot history (`?platform=`, each shot with `stitch` or null); record an uploaded build shot `{ url, width, height, platform, stitch? }` (the platform must be enabled). B18 **stitched shot**: `stitch = { v: 1, width, parts: [{ url, width, height }] (2–6, original files), seams: [{ overlap, auto, confidence }] (one per pair, px of the stitched width), bands: { top, bottom }, keepSticky }`; every part URL must be a build shot file of this project, `width` must equal the image's, and the height the parts and seams give must equal the image's (±1 px) and be ≤ 20 000 px, else `422`. |
| `PATCH /api/p/<slug>/s/<key>/build-shots/<id>` | Browser | Overlay Align: `{ "overlay": { "dx", "dy", "scale" } }` (design px offset, scale 0.25–4 × the fitted width; offsets within ±2 frames) or `{ "overlay": null }` to reset. Last write wins. `200 { "buildShot": … }`. |
| `POST /api/p/<slug>/s/<key>/reviewed` | Browser | `{ "reviewed": true, "platform"? }` (`platform` required when both are enabled). Idempotent. |
| `POST /api/p/<slug>/first-pass` | Team | Finish the first pass now. |
| `POST /api/p/<slug>/rounds` | Team | Start a new round `{ "fromRound": 1 }` (`409` if the round already moved on). |
| `POST /api/uploads` | Browser (team for imports) | Presigned upload URL: `{ "pathname", "contentType", "size", "clientPayload" }` → `{ "url", "headers", "publicUrl" }`. `PUT` the file to `url` with exactly those `headers`; the signature binds path, type and size (10 min). Import files are overwritable, build shots are not. Build shot paths: `projects/<id>/build/<key>-<platform>-<ms>.<png|jpg|webp>`, a stitched shot's parts add `-p1` … `-p6` before the extension (PNG/JPG/WebP, ≤ 15 MB each). |
| `GET` · `PUT /api/storage/<key>` | Public · signed URL | **Local driver only** (dev and tests; `404` with R2): serves stored files and accepts presigned PUTs, like the R2 bucket. |
| `POST /api/projects` · `GET /api/projects/lookup` · `PATCH/DELETE /api/projects/<id>` · `GET …/<id>/import`, `POST …/<id>/screens`, `POST …/<id>/finish` | Team | Create / look up / rename, archive, delete a project and the import wizard. `PATCH` also takes `platforms` (`["ios"]`, `["android"]` or both), `vennStoreKey` (the Venn store for UAT, lowercase `a-z0-9_-`, `null` clears) and `vennCompareStores` (≤ 10 keys) (B19). Each registered screen may carry `designContext` (its design notes from the package's annotations). |
| `POST /api/projects/<id>/duplicate` · `POST /api/projects/<newId>/copy` | Team | Duplicate project (SPEC §10.1). First call: body `{name, options: {issues, buildShots, progress}}` → `201 {copy: {projectId, slug, name, done, copied, total, missing}}`. Then repeat the second call until `copy.done` is true (≈ 20 s of file copying per call; safe to repeat or resume). `409` for an unfinished import, `422` for issues without build shots. |
| `GET` · `POST /api/inbox` · `DELETE /api/inbox/<packageId>` | Team (cookie or `x-snag-passcode`) | Packages waiting to import (from the database). `POST` registers a zip the packager already uploaded: body = `{ packageId, name, fileName, createdAt, screens, size, figmaUrl, url }`; `url` must be this app's storage URL of `inbox/<packageId>/<fileName>` and the stored size must match (`422` otherwise). Re-publishing replaces the entry. `DELETE` removes the entry and its files. |
