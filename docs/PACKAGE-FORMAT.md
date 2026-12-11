# Formats: package, snag report, suggestions, Claude export, changes, Claude hub

Seven formats connect Snagboard to the outside world (package, exports, suggestions, feature catalogue, Export for Claude, changes from Claude, Claude hub). They are contracts: change them only
by bumping the version and keeping the app able to read the previous version.
The zod schemas live in `shared/` and are the code version of this document.

---

## 1. Design package — `*.snagpkg.zip` (format `snagpkg`, version 1)

```
<name>.snagpkg.zip
├── manifest.json
├── screens/<screenKey>.webp        (or .png, see image rules)
├── thumbs/<screenKey>.webp
└── annotations/<screenKey>.json
```

`screenKey` = Figma node id with `:` replaced by `-` (e.g. `101:530` → `101-530`). Instance-style ids
(`I1:2;3:4`) are never screens. Keys are unique in a package.

### manifest.json

```jsonc
{
  "format": "snagpkg",
  "version": 1,
  "packageId": "pkg_3f9c1a7e",            // random, used to resume imports
  "createdAt": "2026-12-03T14:00:00Z",
  "generator": "snag-packager@1.0.0",
  "source": {
    "figmaFileKey": "FauD41mOS2voUVbWCswK0q",
    "figmaFileName": "Internal WIP - Sculpted by Aimee",
    "rootNodeId": "100:11873",
    "rootNodeName": "App Design v3",
    "rootNodeType": "CANVAS",             // CANVAS | SECTION | FRAME
    "figmaUrl": "https://www.figma.com/design/FauD41mOS2voUVbWCswK0q/?node-id=100-11873"
  },
  "device": { "width": 430, "viewportHeight": 932 },
  "categories": [
    { "key": "c1", "name": "onboarding", "order": 1, "source": "heading" }   // heading | section | fallback
  ],
  "screens": [
    {
      "key": "101-530",
      "figmaNodeId": "101:530",
      "figmaName": "PDP - DEFAULT",
      "displayName": "PDP - DEFAULT",       // unique within the package (see packager rules)
      "stateLabel": "Default",              // or null
      "categoryKey": "c5",
      "order": 41,                          // 1..n, project order
      "frame": { "x": 29700, "y": 3613, "width": 430, "height": 4228 },
      "image": { "path": "screens/101-530.webp", "width": 860, "height": 8456, "scale": 2 },
      "thumb": { "path": "thumbs/101-530.webp", "width": 240, "height": 480 },
      "hash": "c3a1f0e29b7d4410",           // 64-bit dHash of the top viewport, hex
      "annotationsPath": "annotations/101-530.json",
      "figmaLink": "https://www.figma.com/design/FauD41mOS2voUVbWCswK0q/?node-id=101-530"
    }
  ],
  "variantGroups": [
    {
      "key": "v1",
      "phoneKey": "101-3019",
      "fullKey": "101-2904",
      "similarity": 0.94,                    // 0..1, see packager rules
      "reason": "same category, adjacent, top viewport similar"
    }
  ],
  "duplicateGroups": [
    { "key": "d1", "screenKeys": ["<key-a>", "<key-b>"], "reason": "identical image hash and size" }
  ],
  "excluded": [
    { "figmaNodeId": "101:4104", "figmaName": "TYPE", "reason": "label frame" }
  ],
  "tokenNames": {                            // optional; from Figma styles and/or Claude MCP enrichment
    "colors": { "#C5587A": "Raspberry" },
    "fonts": [ { "name": "Font Group/Fonts/Bold", "family": "Gotham", "style": "Medium", "size": 14 } ]
  },
  "warnings": [ "3 screens rendered at scale 1 because they are taller than 8000 px" ]
}
```

Validation rules the app enforces:
- `format === "snagpkg"` and `version === 1`, else "This package was made by a different packager version".
- Every `path` exists in the zip; image `width/height` match the real file (read the header).
- Every `categoryKey`, `phoneKey`, `fullKey`, `screenKeys[]` refers to an existing screen/category.
- A screen is in at most one variant group and at most one duplicate group.
- `image.width / frame.width ≈ image.scale` (± 1 %).

### annotations/<screenKey>.json

All coordinates are in **frame units** (Figma px, origin = top-left of the screen frame).

```jsonc
{
  "screenKey": "101-530",
  "frame": { "width": 430, "height": 4228 },
  "texts": [
    {
      "nodeId": "I111:60075;101:551",
      "name": "Product Title",
      "text": "SECOND SKIN NATURAL GLOW FOUNDATION",   // trimmed to 120 chars
      "box": { "x": 25, "y": 659, "w": 380, "h": 56 },
      "font": { "family": "Gotham", "style": "Medium", "weight": 500, "size": 14,
                "lineHeightPx": 14, "letterSpacingPx": 1, "textCase": "UPPER" },
      "color": "#542338", "opacity": 1,
      "styleName": "Font Group/Fonts/Bold",                // or null
      "mixed": false                                        // true if the text has several styles; then font/color = most used
    }
  ],
  "layers": [ { "nodeId": "101:536", "name": "image-VGallery", "box": { "x": 0, "y": 65, "w": 430, "h": 500 } } ],
  "components": [                                           // optional (packages made before B11 have none)
    { "nodeId": "I101:540;12:3", "name": "GWP cell", "componentName": "SuperListCell-GWP",
      "variant": "Type=Reached", "box": { "x": 16, "y": 820, "w": 398, "h": 96 } }
  ],
  "tree": {                                                 // optional (packages made before B16 have none)
    "v": 1,
    "nodes": [                                              // pre-order: a parent always comes before its children
      { "id": "101:540", "p": -1, "n": "Header", "t": "FRAME", "k": "container",
        "b": [0, 54, 430, 56],                              // x, y, w, h in frame px (absoluteBoundingBox − frame origin)
        "s": { "f": ["#FFFFFF"], "fn": "Surface/White", "r": [0, 0, 12, 12], "st": "#E5E5E5", "sw": 1,
               "al": { "d": "H", "p": [8, 16, 8, 16], "g": 12, "pa": "SPACE_BETWEEN", "ca": "CENTER" },
               "fx": [ { "t": "drop", "c": "#00000014", "x": 0, "y": 2, "bl": 8 } ] } },
      { "id": "101:560", "p": 0, "n": "Title", "t": "TEXT", "k": "text", "b": [16, 70, 200, 24],
        "s": { "ff": "Gotham", "fs": "Medium", "fw": 500, "sz": 14, "lh": 14, "ls": 1, "tc": "UPPER", "ta": "LEFT",
               "col": "#542338", "op": 1, "sn": "Font Group/Fonts/Bold", "ch": "SECOND SKIN NATURAL GLOW" } },
      { "id": "I101:541;12:3", "p": 0, "n": "Close icon", "t": "INSTANCE", "k": "icon", "b": [390, 70, 24, 24],
        "c": "Icon/Close", "vp": { "Size": "24" }, "s": { "f": ["#542338"], "st": null, "sw": 0 } },
      { "id": "I101:541;12:4", "p": 2, "n": "Vector", "t": "VECTOR", "k": "shape", "b": [395, 75, 14, 14],
        "s": { "f": ["#542338"] } },
      { "id": "101:570", "p": -1, "n": "image-VGallery", "t": "RECTANGLE", "k": "image", "b": [0, 110, 430, 500],
        "vb": [0, 110, 430, 400],                           // only when the visible box differs (clipped)
        "s": { "r": 0, "sm": "FILL" } }
    ]
  },
  "designContext": {                                        // optional (packages made before B15 have none)
    "section": null,                                        // the Figma section the screen sits in, if any
    "heading": "pdp (product display page)",                // the category heading text above it, if any
    "items": [
      { "source": "label", "text": "GWP states: reached / not reached", "nodeId": "101:4100" },
      { "source": "note", "text": "Price turns red on sale", "nodeId": "101:4680", "nodeName": "Note" },
      { "source": "category_note", "text": "Editable via Support", "nodeId": "101:4700", "nodeName": "Note" },
      { "source": "annotation", "text": "Tap opens the size guide", "nodeId": "101:551", "nodeName": "Size chip" },
      { "source": "component", "text": "Shows the free gift progress", "nodeId": "I101:540;12:3",
        "nodeName": "SuperListCell-GWP" },
      { "source": "comment", "text": "Is this copy final? — Reply (Aimee): yes", "nodeId": "101:530",
        "author": "Ben", "createdAt": "2026-12-01T10:00:00Z", "resolved": false }
    ]
  },
  "colors": [ { "hex": "#C5587A", "name": "Raspberry", "uses": 12, "kinds": ["text", "fill", "stroke"] } ],
  "fonts":  [ { "family": "Gotham", "style": "Medium", "weight": 500, "size": 14, "lineHeightPx": 14,
                "letterSpacingPx": 1, "name": "Font Group/Fonts/Bold", "uses": 9 } ]
}
```

- `layers` = visible named frames/instances/components up to depth 4 (for element-name suggestions); skip auto names matching `/^(Frame|Group|Rectangle|Vector|Ellipse|Line) ?\d*$/i`.
- `components` (optional, additive — the package stays version 1 and older apps ignore the key) = visible **INSTANCE** nodes
  from depth 1 to 6 (the screen frame is depth 0), with the same visibility, ignored-subtree (status bar, home indicator,
  keyboard) and inside-the-frame rules as `layers`, not filtered by auto names. `name` = the instance's layer name;
  `componentName` = the main component's **component set** name when the component is a variant, else the component's own
  name (from the `components` / `componentSets` maps of Figma's nodes response; `null` when Figma doesn't return it);
  `variant` = the variant's own name (e.g. `Type=Reached`) or `null`. No feature matching happens in the packager — the app
  matches these names against its feature catalogue (SPEC §8.3).
- `designContext` (optional, additive — the package stays version 1; B15) = the designer's context around the screen,
  collected by the packager (rules in PACKAGER.md "Design context"), shown in the app as **Design notes**. `source` is
  `label` (text above the screen) · `note` (Note / Annotation / Sticky frames and stickies near it) · `category_note` (a
  note between the screen's category heading and that category's first row of screens; every screen of the category
  gets it) · `annotation` (Dev
  Mode annotation on a layer; `nodeName` = the layer) · `component` (a used component's description; `nodeName` = its
  component name) · `comment` (Figma comment pinned inside it, only with `--comments`; `author`, `createdAt`,
  `resolved`). `nodeId` = the Figma node the text comes from (the screen for comments pinned by position), or `null`.
  Text is trimmed, runs of spaces collapsed (line breaks kept), at most 500 characters (`…` when cut); at most 30 items,
  in the order label → note → category_note → annotation → component → comment; repeated texts are dropped. The package
  keeps every screen's notes complete; the app shows a component description that is identical on 2+ screens once, as a
  **shared component note** (SPEC §1). The app copies it to
  `screens.designContext` at import and on Refresh design data.
- `tree` (optional, additive — the package stays version 1 and older apps ignore the key; B16) = **every visible node**
  inside the screen frame, any depth and any type (vectors, boolean ops, instances' children…), for precise element
  targeting (SPEC §6.2). Left out, with their subtrees: hidden nodes (`visible: false`), nodes whose visible box is empty
  (outside the frame or a `clipsContent` parent) and the status bar / home indicator / keyboard subtrees (as for `layers`).
  Compact keys: `id` Figma node id · `p` parent index in `nodes` (−1 = the screen frame) · `n` layer name · `t` Figma type ·
  `k` kind · `b` box `[x, y, w, h]` frame px · `vb` visible box when clipping makes it smaller · `c` component name
  (instances: the component **set** name for a variant, else the component's name) · `vp` variant properties
  (`{"Size": "24"}`) · `s` spec. `path` is not stored: the app derives it from the parent chain (names joined with
  ` › `, the frame left out).
  - **Kinds** (`k`): `text` = TEXT · `image` = a node with a visible IMAGE fill and no visible children · `icon` = a
    VECTOR, BOOLEAN_OPERATION, STAR or REGULAR_POLYGON of at most 96×96 that is not inside an icon, or an
    INSTANCE / FRAME / GROUP / COMPONENT that is at most 64×64 and whose name or component name looks like an icon
    (`/(^|[^a-z])(icons?|ic|glyph|chevron|arrow|close|logo)([^a-z]|$)/i`), or at most 96×96 with only vector
    descendants · `container` = other FRAME / GROUP / INSTANCE / COMPONENT / COMPONENT_SET / SECTION · `shape` =
    anything else (incl. vectors inside an icon).
  - **Spec** (`s`, keys present when known): text — `ff` family, `fs` style, `fw` weight, `sz` size, `lh` line height px
    (null = auto), `ls` letter spacing px, `tc` text case, `ta` horizontal align, `col` colour, `op` opacity, `sn` text
    style name, `ch` characters (≤ 120), `mx` true when mixed (then the most used style, as `texts`) · icon — `f` solid
    fill colours (the icon's own and its vectors', unique, most used first), `st` stroke colour, `sw` stroke weight ·
    container — `f` solid fills (first = background), `r` corner radius (one number, or `[tl, tr, br, bl]` when they
    differ), `st`, `sw`, `al` auto layout (`d` H | V, `p` padding `[t, r, b, l]`, `g` item spacing, `pa` / `ca` primary /
    counter axis alignment), `fx` shadows (`t` drop | inner, `c` colour `#RRGGBBAA`, `x`, `y`, `bl` blur, `sp` spread) ·
    image — `r`, `sm` scale mode (FILL | FIT | CROP | TILE) · shape — `f`, `st`, `sw`, `r`. Any kind may have `fn` (fill
    style name) and `o` (layer opacity, when < 1). Colours are uppercase hex, `#RRGGBBAA` when the paint has alpha < 1.
    Colour names come from styles and `--token-names`, as for `colors` (Figma variables are not read).
  - The packager warns when a screen's tree is larger than 2 MB of JSON.
- Colours include solid fills and strokes of visible nodes (hex uppercase `#RRGGBB`; opacity separate). Gradients/images are not listed.

### Image rules
- Default export: PNG from Figma at scale 2, converted to WebP quality 90.
- If `height × 2 > 16000` use scale 1; if `height > 16000` keep PNG (WebP max is 16383 px).
- Thumbs: 240 px wide WebP q80, cropped to max 480 px high from the top.

---

## 2. Snag report — `export.md` (format `snag-report@10`)

Made for humans and for an AI agent (Cursor/Claude) that creates Jira tickets. Keep exactly this shape:

````markdown
# Snag report — <project name>
- Project: <app url>/p/<slug>
- Figma: <figmaUrl>
- Exported: 2026-12-03 14:20 UTC · Round 2 · Filter: status=open
- Counts: 31 open (P1 4 · P2 19 · P3 8)

<!-- snag-report@10 -->

## Shared component notes            (only when an issue's screen uses one; each listed once)
- **S1** · Product Grid Cell / SuperGrid · 43 screens: PLP grid cell. 2:3 image, centred title …

## <Category name>

### SNAG-12 · P2 · PDP - DEFAULT › Price — wrong colour
- **Snag ID:** SNAG-12            (stable; use as Jira label `snag-<slug>-12`)
- **Status:** open · Round created: 1            (overall: open while any platform is open)
- **Platforms:** iOS open (last confirmed: round 2) · Android resolved
- **Screen:** PDP - DEFAULT (state: Default) · step 41
- **Assignee:** Ben            (only when set)
- **Element:** Price            (an issue without a picked node: the typed name. With one, B16 / `@8`:)
- **Element:** Header › Actions › Close icon (icon · 24×24) · node `I101:541;12:3` · [Figma node](https://www.figma.com/design/<key>/?node-id=I101-541%3B12-3)
                                  (prefixed "<typed name> — " when the typed name differs; ends with "via alignment" or
                                   "approximate (build shot not aligned)" when picked on a build shot)
- **Element spec (from Figma):** 24×24 · fill #542338 (Cherry Cocoa) · component Icon/Close (Size=24)     (only with a node)
- **Parent (from Figma):** Actions · auto layout horizontal · padding 8/16/8/16 · gap 12 · align center / center     (only when the parent has auto layout)
- **Type:** Colour            (only when set: Colour · Font · Spacing · Missing · Copy · Layout · Behaviour)
- **Feature:** GWP (feature) · label feature-gwp            (only when set: name, kind and its Jira label `feature-<key>`)
- **Where:** design pin at 41% / 12%            (or "build shot box …")
- **Expected (from Figma):** Gotham Medium 14/14 · #542338 (Cherry Cocoa)     (only when attached; "Expected (unconfirmed)" for auto data, B17)
- **Measured:** iOS · colour #3A3A3A vs expected #542338 · ΔE 18.2 ✗ · box 212×48 vs design 200×44 (+12, +4)     (build-side issues with visual facts, SPEC §9.4; one entry per platform, `;`-separated)
- **Design notes:**            (the screen's design notes, only when it has some; at most 5, each ≤ 200 chars)
  - Label: GWP states: reached / not reached
  - Note: Price turns red on sale
  - Annotation (Size chip): Tap opens the size guide
  - Shared component notes: S1 (Product Grid Cell / SuperGrid)
  (later issues on the same screen: `- **Design notes:** see SNAG-12`)
- **Description:**
  > Price shows in black in the app; design uses Cherry Cocoa.
- **Links:** [Open in Snagboard](<url>/p/<slug>/s/101-530?issue=12) · [Figma frame](<figmaLink>) · [Crop image](<url>/api/p/<slug>/issues/12/crop.png)
- **Duplicate of:** SNAG-10            (only on a duplicate, SPEC §5)
- **Duplicates:** SNAG-14, SNAG-15            (only on an original that has some)
- **Jira:** — (or ABC-123)
- **Proposal:** https://…            (only when the issue has a Venn proposal link, B19)
- **Replies:** 2 (latest: "Still there on build 1.4.2" — Anna)
````

Title line format: `SNAG-<n> · <severity> · <screen displayName> › <element> — <first line of body, max 80 chars>`.

Changes from `@9`: new **Proposal** line (B19).

Changes from `@6`: new **Design notes** block (B15) — the screen's design notes on the first issue of each screen in
the report, `see SNAG-n` on the others; component descriptions shared by 2+ screens of the project are listed once
in **Shared component notes** after the header (ids S1, S2 … in screen order, max 200 chars each) and referenced as
`Shared component notes: S1 (<component>)`. Labels: `Label`, `Note`, `Category note`, `Annotation (<layer>)`, `Component (<name>)`,
`Comment (<author>, <yyyy-mm-dd>[, resolved])`; `+ N more` when there are more than 5.

Changes from `@5`: new **Measured** line (visual facts, SPEC §9.4).

Changes from `@4`: **Duplicate of** / **Duplicates** lines; the header's Counts leave duplicates out (SPEC §5).

Changes from `@3`: new **Feature** line (SPEC §6.2); a `feature` filter shows in the header's Filter.

Changes from `@2`: new **Type** line; **Expected** comes from the issue's stored `expectedSpecs` (the element it was
created over, SPEC §6.2) — a layer reads `image-VGallery · 430×500` — and falls back to the text layer under the
pin/box centre as before; letter spacing (`· ls 1`) is included when it isn't 0.

Changes from `@1` to `@2`: the `Last confirmed` part of **Status** moved into **Platforms** (one entry per platform the issue
is on, with its own status and last confirmed round); new **Assignee** line; links carry `?platform=` (the filter's
platform, else the issue's first). With a `platform` filter, the header's Filter shows it and only issues on that
platform are listed.

### 2.1 Fix with Venn proposal tasks — `snag-tasks@8` (Fix with Venn proposal, Send to… → fix-with-venn-proposal, hub `tasks.md`, ZIP `tasks.md`)

One short task per issue (B19, about 15 lines) for Cursor with the **Venn MCP**: the developer investigates the store
config read-only and, when config can fix it, creates a **DRAFT UAT proposal** (never production). The Task wording
comes from `prompts/send/fix-with-venn-proposal.md` (`## Task`, `## Submit off`, `## Submit on`, `## Compare`,
`## Batch`, `## Write back`); the app fills in `{store}`, `{scope}`, `{submit}`, `{stores}`, `{n}`. Design notes and the
`Element spec (from Figma)` line are not part of a task. Duplicates are left out. No links unless chosen.

One issue (options: Figma layer link + Snagboard issue link on, platform iOS):

````text
SNAG-12 · P2 · iOS · PDP - DEFAULT (Default) › Price
Store: sculpted-uat (Venn MCP)            (no store: "Store: not set — ask me which UAT store before reading config (Venn MCP)")

Problem [Colour]: Price shows in black in the app; design uses Cherry Cocoa. Android is fine.
            (the description, ≤ 300 chars, + the platform difference: "Android is fine." / "Android: won't fix." /
             "Not reported on Android." / "Also open on Android."; nothing on a one-platform project)
Expected (from Figma): Gotham Medium 14/14 · #542338 (Cherry Cocoa)
            ("Expected (unconfirmed)" for auto data; none attached → "Reference (Figma spec): …" from the picked node; neither → no line)
Element: Price            (path + kind + size with a picked node, e.g. "Header › Logo (icon · 24×24)")
Measured (iOS): colour #3A3A3A vs expected #542338 · ΔE 18.2 ✗            (visual facts of each task platform, if any)
Figma frame: https://www.figma.com/design/FILE/?node-id=101-2            (option; "Figma layer:" with a picked node)
Snagboard issue: https://snag.example.com/p/<slug>/s/101-2?issue=12&platform=ios            (option)
Proposal: https://…            (only when the issue already has a proposal link)

Task:
1. Investigate read-only where this comes from in the sculpted-uat store config: theme, layouts, modules, custom pages — iOS settings where the config is platform-specific.
2. If config can fix it, create a DRAFT UAT proposal (create_proposal) with the minimal change and show before → after. Create a draft and wait for my OK.
            (Submit for review automatically: "Then submit_proposal and give me the review URL.")
3. If it isn't config-fixable, make no proposal — explain why and what code change is needed.
Before proposing, check how other-uat configure this (compare_stores/get_document) and follow their pattern.            (Compare with other apps)

Done when: Price on PDP - DEFAULT (Default) matches Gotham Medium 14/14 · #542338 (Cherry Cocoa) on iOS.
Write back: SNAG-12 → proposal <review URL>
````

Platform: the dialog's choice (iOS · Android · Both); "auto" (Send to…, batches "As reported") = the issues' open
platforms. A platform the issue isn't on falls back to the issue's own. With one platform the Task scope says
"— iOS settings where the config is platform-specific".

Several issues: one header block, then compact entries grouped by screen (project order, then number):

````text
# Fix with Venn proposal — <project name>
Store: sculpted-uat (Venn MCP)
Issues: 4 · grouped by screen · Platform: as reported (each issue's open platforms)

Task, for each issue:
1. … 2. … 3. …            (as above; scope "on the platform(s) named in each issue")
Make one proposal per screen or theme change rather than per issue when the same setting fixes several issues, and say which SNAGs it covers.
Write back one line per issue: SNAG-n → proposal <review URL>

<!-- snag-tasks@8 -->

## PDP - DEFAULT (Default) · step 2

- SNAG-12 · P2 · iOS · PDP - DEFAULT (Default) › Price
  Problem [Colour]: …
  Expected (from Figma): …
  Element: Price
  Done when: …
````

**Data only** (hub `tasks.md` / `task/<n>.md`, Export for Claude ZIP `tasks.md`): the same entries without Task,
compare and Write back lines; the Figma and Snagboard links are always included (the hub adds `Hub issue page:`), and
the header shows `Project: … · Exported: … · Round N · Filter: …` instead of the Task block.

**Write-back** (Paste from Claude, SPEC §9): lines `SNAG-12 → proposal <https url>` anywhere in the answer (also `#12`,
`->`, `=>`, `:`, `<url>`, `[title](url)`, bullets, bold; `SNAG-12, SNAG-14 → proposal <url>` for one proposal covering
several). `SNAG-n → no proposal (…)` and other lines are ignored. Sets the issues' `proposalUrl`.

### 2.2 Jira CSV and JSON export

- `export.csv` columns: `Summary, Description, Priority, Component, Labels, Labels, Labels, Labels, Snag ID, Platform,
  Feature, Screen, Figma link, Snag link, Image link, Proposal link`. `Proposal link` is the issue's Venn proposal review link (B19; empty when none). `Component` is the issue type label (`Colour`, `Font`…; empty when
  none). The four `Labels` hold `snag-<slug>-<n>`, `ios`, `android` (empty when not on it) and `feature-<key>` (empty
  without a feature). `Feature` = the feature's name (B11 added the fourth Labels column and Feature).
- `export.csv` leaves duplicates out (one Jira ticket per real problem). Send handoffs (create-jira, fix-with-venn-proposal,
  dev-handoff, `snag-tasks@8`) leave them out too. The CSV Description starts with the Element lines in plain text
  (`Element: <path> (<kind> · W×H) · node <id>`, `Figma node: <url>`, `Element spec (from Figma): …`, `Parent (from Figma): …`)
  when the issue has a picked node, else `Element: <name>`.
- `export.json` is `snag-export@9` (schema in `shared/export-schema.ts`). `@9` adds issues' `proposalUrl` (string or `null`, B19). `@8` adds issues' `expectedConfirmed` (false = auto data,
  "Expected (unconfirmed)") and `autoData` (`{expected?: true, feature?: true}` or `null`), screens stay as they are, and a
  top-level `hiddenScreens[]` lists hidden duplicate screens (`{key, displayName, duplicateOf, duplicateOfName, note, markedAt,
  markedBy, stepUrl}`; their issues are left out). `@7` adds issues' `element` (SPEC §4: the
  picked design node with its spec "from Figma", or `null`) and `links.figmaNode` (the node link, or `null`). `@6` adds issues' `visualFacts` (SPEC §4 / §9.4: `{v, ios?, android?}` or
  `null`). `@5` added issues' `duplicateOf` (number or
  `null`) and `duplicates` (numbers of the issues marked as its duplicates). `@4` adds issues' `feature` (`{key, name, kind}`
  or `null`) and a top-level `features[]`: `{key, name, kind, vendor, platforms: {ios?, android?: {status, statesChecked,
  statesTotal, checked[]}}, statesToCheck[], screens[] (keys), openIssues[] (numbers), assignee, notes}` (one per project feature, enabled platforms only). `@3` adds issues' `type` (`colour`, `font`,
  `spacing`, `missing`, `copy`, `layout`, `behaviour` or `null`) and `expectedSpecs` (the stored element, see SPEC §4,
  or `null`). `@2` added project `platforms`, screens' `buildShots`/`reviewed` per platform, issues' `platforms[]`,
  `assignee`, `lastSentAt`, `lastSentTo`, and `counts.byPlatform`.

### 2.3 Feature checklist — `features.md` (format `snag-features@1`)

Data for the **feature-checklist** Send template and `GET /api/p/<slug>/features.md`. Status per feature and platform:

````markdown
# Feature checklist — <project name>
- Project: <app url>/p/<slug>
- Exported: 2026-12-03 14:20 UTC · Round 2
- Platforms: iOS, Android
- Coverage: iOS 31 / 38 checked · Android 12 / 38 checked

<!-- snag-features@1 -->

## Integrations

### Recharge (Recharge)
- **Status:** iOS Works · Android Has issues
- **States:** iOS 4 / 4 · Android 2 / 4 (not checked: Skip, Cancel)
- **Screens:** 3 — ACCOUNT - RECHARGE, PDP - SUBSCRIPTION, …            (first 5 names; "not detected on a screen" when 0)
- **Open issues:** SNAG-12, SNAG-15            (open on any platform; "none" when 0)
- **Assignee:** Ben            (only when set)
- **Notes:** Test with a paused subscription too.            (only when set; first line)
````

Kinds in the order Features, Modules, Flows, Integrations (only those present), features by name. `(Vendor)` after the
name only when a vendor is set. Coverage: checked = any status but Not checked.

---

## 3. Suggestions — JSON pasted into the app or POSTed (format `snag-suggestions@1`)

```json
{
  "format": "snag-suggestions@1",
  "project": "<slug>",
  "suggestions": [
    {
      "screenKey": "101-530",
      "target": "build",
      "shape": "box",
      "x": 0.05, "y": 0.14, "w": 0.4, "h": 0.03,
      "elementName": "Price",
      "body": "Price is #000000 in the build; design uses #542338 (Cherry Cocoa).",
      "severity": "P2"
    }
  ]
}
```

Rules: `x, y, w, h` in 0..1 relative to the target image; `w`/`h` omitted for `shape: "pin"`. `target: "build"`
requires the screen to have a current build shot. Max 200 suggestions per paste. The app creates them as
`status: "suggested"`, `source: "claude"`.

Optional `type`: one of `colour`, `font`, `spacing`, `missing`, `copy`, `layout`, `behaviour` (SPEC §1).

Optional `platform`: `"ios"`, `"android"` or `"both"`. Default: the project's only platform; on a two-platform project
`both` for design targets. A **build** target on a two-platform project must name `ios` or `android` (that platform
needs a current build shot).

---

## 4. Feature catalogue — `snag-catalogue@1` (Export catalogue, seed file) and Excel/CSV import

The team-wide catalogue (SPEC §8.2). `shared/feature-catalogue.seed.json` (the first-run seed) and the **Export catalogue**
download use this shape; `id`, timestamps and version are not part of it:

```json
{
  "format": "snag-catalogue@1",
  "features": [
    { "key": "gwp", "name": "GWP", "kind": "feature", "vendor": null,
      "matchRules": ["gwp"],
      "statesToCheck": ["Not reached", "Reached", "Options", "Redeemed", "Out of stock"],
      "notes": null, "active": true }
  ]
}
```

- `kind`: `feature` | `module` | `flow` | `integration`. `matchRules`: keywords or `/regex/` (SPEC §8.3). `key`: kebab of
  the name, unique; kept when the name changes.

### Excel / CSV import columns

One row per feature, headers in the first row, any sheet (picked in the dialog). The dialog guesses the mapping from the
headers (case and spacing ignored; aliases in brackets) and lets you change it:

| Column | Required | Aliases | Value |
|---|---|---|---|
| **Name** | yes | feature, feature name, integration | Merge key (case-insensitive). Rows without a name are skipped. |
| **Kind** | no | type, category | `feature`, `module`, `flow`, `integration` (also `integrations`, `modules`, `flows`, `features`; case ignored). Empty = `feature` for new rows. Anything else → the row is skipped with a reason. |
| **Vendor** | no | provider, partner, app | Free text. |
| **Match keywords** | no | keywords, match, rules, figma names, components | Several values separated by `;` or line breaks. Each is a keyword or `/regex/`. Empty for a new row = the name itself. |
| **States to check** | no | states, checklist, states to test | Several values separated by `;` or line breaks. |
| **Notes** | no | note, comments, description | Free text. |
| **Active** | no | enabled | `yes`/`no`, `true`/`false`, `1`/`0`; empty = unchanged (new rows active). |

Merge by name: a new name creates a feature; an existing one gets non-empty text cells replaced and list cells (keywords,
states) **added** to its lists (duplicates ignored, case-insensitive). Nothing is deleted. CSV: UTF-8 (BOM allowed),
comma or semicolon delimiter (detected from the header line), RFC 4180 quoting.

---

## 5. Export for Claude — ZIP (format `snag-claude-export@1`)

One ZIP from **Export for Claude** (SPEC §9.2), named `snagboard-<project name as kebab>-<yyyymmdd-hhmm>.zip` (UTC).
Everything in it is **data** — no instructions to an AI. Suggested issues are never in it.

```
README.md                      what this is, as-of, round, scope, data dictionary, file list
overview.md                    project numbers (from the stats service = the dashboard's numbers)
issues.md                      the issues in scope: category → screen → issue, with the card file under each issue
tasks.md                       the same issues as data-only Fix with Venn proposal tasks (snag-tasks@8, §2.1; duplicates left out)
activity.md                    events in scope, newest first, by day
data.json                      everything above, machine-readable (snag-claude-export@1)
images/issues/SNAG-12.png      issue card per issue (Compact: P1/P2 only; none when cards are off)
images/screens/101-530-ios.png full screen, design | build (only with "Include full screens"; -1, -2 … when split)
```

Each image file is written once. Text files are deflated, PNGs stored.

**Flat layout** (`layout=flat`, always for the **Project baseline** preset): no folders — every file sits at the top of
the ZIP and cards are named `SNAG-12.png` (screen files `101-530-ios.png`), because Claude Projects take files, not
folders. The Card lines in issues.md and `files[].path` in data.json use these names. Baseline = `status=open`, Full,
cards for every open issue, no screens; starting it records the project's baseline (SPEC §8.7).

### README.md
Title `# Snagboard export — <project name>`, then: one paragraph saying what Snagboard and this export are; Project
link, Figma link, **As of** (UTC), **Round**, **Platforms**, **Scope** (the filter in words, e.g. `status=open ·
platform=ios`), **Mode** (`Full`, `Compact`, `Changes since 2026-12-01 09:00 UTC`, `Changes since round 2 started`),
counts (issues, cards, screen files), format line `<!-- snag-claude-export@1 -->`. Then **Files** (each text file with
its size, then the image folders with their file counts) and the **Data dictionary**: statuses (overall and per
platform, how overall is derived), rounds (New this round, Persisting, Not re-checked yet, Resolved this round), severity
(P1 broken or wrong content/function · P2 visibly different from design · P3 polish), issue types, sources (human,
claude), features (kinds, statuses), duplicates, IDs (`SNAG-n`, Jira label `snag-<slug>-<n>`, `feature-<key>`), where
(`design pin at 41% / 12%` = relative position on the design image or build shot) and link formats (issue link, card
image, Figma frame).

### overview.md
`# Overview — <project name>`, as-of line, `<!-- snag-claude-overview@1 -->`, then tables (numbers for the whole project,
never narrowed by the export scope; duplicates and suggested issues are not counted except where named):

- **Headline**: rows Open · Persisting · Not re-checked yet · New this round · Resolved · Resolved this round · Won't fix ·
  Suggested; columns All and one per enabled platform. Then `Duplicates (not counted): N`.
- **Open by platform × severity**: one row per platform + All; columns P1, P2, P3, Total.
- **Open by category** (Open, Resolved, Total) · **Open by feature** (feature, kind, open) · **Open by type** ·
  **Open by assignee** (incl. Unassigned).
- **Review progress**: per platform reviewed / screens.
- **Rounds**: per round Opened (created in it), Resolved (resolved during it), Persisting (re-checked "still there"
  during it). The current round's row equals the dashboard (New this round, Resolved this round, Persisting).
- **Feature coverage**: per platform checked / total and the count per feature status.
- **Top 10 screens by open issues**.

### issues.md (`<!-- snag-claude-issues@1 -->`)
````markdown
# Issues — <project name>
- As of: 2026-12-07 14:20 UTC · Round 2 · Scope: status=open · Mode: Full
- Issues: 24 · Cards: 24

<!-- snag-claude-issues@1 -->

## <Category name>

### PDP - DEFAULT (state: Default) · screen 101-530 · step 41
- **Design notes:**            (only when the screen has some; Compact: at most 5, each ≤ 200 chars)
  - Section: Cart · Heading: pdp (product display page)            (when known)
  - Label: GWP states: reached / not reached
  - Note: Price turns red on sale
  - Annotation (Size chip): Tap opens the size guide
  - Component (SuperListCell-GWP): Shows the free gift progress
  - Comment (Ben, 2026-12-01): Is this copy final? — Reply (Aimee): yes

#### SNAG-12 · P2 · Price — wrong colour
- **Card:** images/issues/SNAG-12.png
- **Status:** open · Round created: 1 · Source: human
- **Platforms:** iOS open (last confirmed: round 2) · Android resolved
- **Element:** Price            (with a picked node: the §2 Element, Element spec and Parent lines, B16)
- **Type:** Colour            (only when set)
- **Feature:** GWP (feature)            (only when set)
- **Where:** design pin at 41% / 12%
- **Expected (from Figma):** Gotham Medium 14/14 · #542338 (Cherry Cocoa)            (only when attached; "Expected (unconfirmed)" for auto data)
- **Measured:** iOS · colour #3A3A3A vs expected #542338 · ΔE 18.2 ✗            (only when measured, SPEC §9.4)
- **Assignee:** Ben            (only when set)
- **Duplicate of:** SNAG-10            (or **Duplicates:** SNAG-14, SNAG-15; only when set)
- **Jira:** ABC-123            (only when set)
- **Description:**
  > Price shows in black in the app; design uses Cherry Cocoa.
- **Latest reply:** "Still there on build 1.4.2" — Anna · 2 replies            (only when there are replies)
- **Link:** <app>/p/<slug>/s/101-530?issue=12&platform=ios
````
The **Card** line always comes right under the issue heading: the file in the ZIP, `none (compact: P3)`, `none (cards
off)`, or — in the live link — the absolute `card.png` URL. **Compact** keeps the heading and Card line and folds the
rest into one line plus the description cut to 300 characters:
````markdown
#### SNAG-12 · P2 · Price — wrong colour
- **Card:** images/issues/SNAG-12.png
- iOS open · Android resolved · Colour · GWP · Expected: Gotham Medium 14/14 · #542338 · @Ben · Jira ABC-123
  > Price shows in black in the app; design uses Cherry Cocoa.
````

### activity.md (`<!-- snag-claude-activity@1 -->`)
Events of the issues in scope (and project events: rounds, first pass, Claude batches), newest first, one `## yyyy-mm-dd`
section per UTC day, at most 2,000 lines (the header says when cut):
````markdown
## 2026-12-07
- 14:20 · Anna · SNAG-12 · iOS: open → resolved
- 14:19 · Anna · SNAG-14 · marked duplicate of SNAG-12 · via Claude ("Triage of round 2")
- 14:02 · Ben · SNAG-12 · re-checked on Android: still there
- 13:40 · Ben · PDP - DEFAULT · iOS build shot added (round 2)
- 13:12 · Anna · SNAG-15 · sent to create-jira
````

### data.json (`snag-claude-export@1`, zod schema `shared/claude-export-schema.ts`)
`{ format, asOf, project {slug, name, url, figmaUrl, round, platforms, firstPassCompletedAt, lastClaudeExportAt},
scope {filter (snag-export@9 filter), filterText, mode: full|compact|since_last|since|live|hub, layout: folders|flat, since {at, label} | null,
cards, screens, note}, stats (the overview's numbers: ProjectStats of src/server/stats.ts + duplicates,
openByPlatformSeverity, byAssignee, byFeature, perRound, featureCoverage), categories [{key, name}], screens
[snag-export@9 screen without compareUrls + {category, files [], designContext (PACKAGE-FORMAT §1 or null, without the
shared component notes; B15, additive), sharedNotes ["S1", …]}], issues [snag-export@9 issue (incl. duplicateOf,
duplicates, visualFacts, proposalUrl) + {screenName, category, card (ZIP file, or absolute card.png URL in the live link, or null), cardUrl
(always the card.png URL), replyCount}], features [snag-export@9 features], activity [{at, by, type, issue, screen,
platform, text, source: human|claude, note}], activitySince, files [{path, kind: text|card|screen, issue?, screen?,
platform?}], sharedComponentNotes [{id, componentName, text, nodeId, screens [keys]}] (B15) }`. No compare-tile URLs: images are the cards (and, when asked, the screen files).

### Images
- **Issue card** `images/issues/SNAG-<n>.png` (also `GET /api/p/<slug>/issues/<n>/card.png?platform=`): at most
  1200 px wide. Left = the design crop, right = the same region cropped from the platform's current build shot, both at
  the same scale (design px). The region is the box plus 24 px on each side (at least 160 px), or 320 design px around
  a pin, clamped to the frame; a
  build position maps to design units through the shot's saved Overlay alignment, else by the shared width. The pin/box
  is drawn on both. Caption strip under the crops (pixel font, upper case): line 1 `SNAG-12 · P2 · IOS OPEN · ANDROID
  RESOLVED · PDP - DEFAULT › PRICE`, line 2 `EXPECTED: GOTHAM MEDIUM 14/14 · #542338` when known. No current build shot on
  that platform → design crop only and the caption says `NO IOS BUILD SHOT — DESIGN ONLY`. Platform = the scope's
  platform, else the first platform where the issue is open, else its first platform.
- **Screen** `images/screens/<key>-<platform>[-<k>].png`: design and that platform's current build shot side by side
  at 600 px per column (as `compare.png`), numbered pins/boxes of the in-scope issues drawn on both, at most 1600 px tall
  per file; longer screens are split into `-1`, `-2` …. Only screens that have issues in scope.

### Estimate (shown in the dialog before generating)
- **Tokens** ≈ ceil(text characters ÷ 4) + 1,200 × image files.
- **Bytes** ≈ text bytes × 0.35 + issue cards × 260 KB + screen files × 700 KB. Measured on the sample package
  (2026-12-08): design-only cards ≈ 8 KB (flat test screens); cards with a noisy, photo-like build shot ≈ 530 KB
  (max 820 KB), screen files ≈ 1.3 MB. Real screenshots fall between, so the constants sit in the middle; the
  estimate is a guide, not a promise.
- Warning above 25 MB or 150,000 tokens. Presets: **Triage (compact)** = status open, Compact, cards on (P1/P2), no
  screens · **Round report** = all statuses, changes since the current round started, cards on, no screens · **Full
  archive** = all statuses, Full, cards on, screens on.

### Live link — `GET /p/<slug>/claude.md` (and `GET /api/p/<slug>/claude.json`)
README + overview + compact issues + activity of the last 7 days, in one Markdown file (sections separated by `---`).
Card lines are absolute `card.png` URLs; no screen images. Same filters as the exports (default `status=open`).
`claude.json` is the same data as `data.json` (Compact, cards as URLs). Cached 60 s.

---

## 6. Changes from Claude — `snag-changes@1` (Paste from Claude, `POST /api/p/<slug>/changes`)

```json
{
  "format": "snag-changes@1",
  "project": "<slug>",
  "note": "Triage of round 2",
  "changes": [
    { "issue": 12, "set": { "severity": "P1" } },
    { "issue": 14, "set": { "duplicateOf": 12 } },
    { "issue": 15, "set": { "assignee": "Anna" } },
    { "issue": 16, "set": { "status": { "android": "resolved" } } },
    { "issue": 17, "set": { "jiraKey": "ABC-101" } },
    { "new": { "screenKey": "101-530", "target": "design", "shape": "pin", "x": 0.4, "y": 0.2,
               "elementName": "Price", "body": "Price is bold in the build.", "severity": "P3" } }
  ]
}
```

- `set` takes one or more of: `severity` (`P1`–`P3`), `type` (issue type or `null`), `assignee` (2–40 chars or
  `null`), `duplicateOf` (issue number or `null`), `jiraKey` (`ABC-123` or `null`), `status` (`open`, `resolved`,
  `wont_fix` for every platform the issue is on — where allowed — or `{ "ios": …, "android": … }`).
- `new` = one `snag-suggestions@1` item (§3); it is created as a `suggested` issue.
- `note` (optional, ≤ 500 chars) is shown in the activity with every change of the batch. Max 200 changes.
- A ```` ```json ```` fence around the JSON is ignored. `project` ≠ the slug → the whole paste is refused.
- Per row, never guessed: unknown or deleted issue, a status change SPEC §5 doesn't allow, a platform the issue isn't on,
  a suggested issue (accept it first), duplicate rules (SPEC §5), a value equal to the current one → the row is listed
  with its reason and skipped. Rows that change an existing issue need team (SPEC §2).
- Applying is all-or-nothing: if an issue changed between the preview and Apply, nothing is applied (409, "check again").

---

## 7. Claude hub — `snag-hub@1` (`/c/<key>/…`, SPEC §9.3)

Small read-only pages; every `.md` has a `.json` twin. Data only. Every link is absolute.

**Header** (first lines of every `.md`):
````markdown
# Issues — Sample app
Project: Sample app · Round 2 · Platforms: iOS, Android · As of 2026-12-10 14:20 UTC · Format: snag-hub@1
<!-- snag-hub@1 page=issues -->
````
**JSON twin**: `{ "format": "snag-hub@1", "page": "issues", "project": {"name", "round", "platforms"}, "asOf",
"data": … }` — `data` is the page's content as structured data (index: `{snapshot, headline, journey, pages[]}`;
issues: `{filter, page, pages, total, issues[{number, title, severity, platforms, type, feature, assignee, jiraKey,
url, cardUrl}], prev, next}`; issue: the data.json issue + `{replies[], timeline[]}`; overview: the data.json `stats`;
…).

**index.md** sections: Snapshot (project, Figma, round, platforms, first pass, journey stage, Next step) · Headline
numbers (All + per platform) · Hidden duplicate screens (B17, only when any: name → original, step link) · Pages (a
table: page, use when…, URL) · Quick filters (ready-made `issues.md` URLs). Under ~10k tokens (tokens ≈ characters ÷ 4).

**issues.md** line (one per issue, ordered by category, screen position, number):
```
- SNAG-12 · P2 · iOS open · Android resolved · PDP - DEFAULT › Price — wrong colour · Colour · GWP · @Ben · ABC-123 · <app>/c/<key>/issue/12.md
```
Duplicates are listed with `· duplicate of SNAG-10`. Pages are cut at ~32,000 characters (≈ 8k tokens); a page
footer lists `Page 2 of 3`, `Previous: <url>`, `Next: <url>`.

**issue/<n>.md**: the issues.md full block of §5 (Card = absolute `card.png` URL), then `## Replies` (every reply:
`- 2026-12-07 14:20 · Anna: text`), `## Timeline` (the thread's progress steps) and `## Links` (Snagboard, Figma
frame, card per platform).

**tasks.md** (B19): data-only `snag-tasks@8` entries (§2.1, no Task steps), grouped `## <screen> · step N` with one
`- SNAG-n · Pn · <platforms> · <screen> › <element>` entry each; takes the issues.md filters (default `status=open`) and
`since`, leaves duplicates out, pages like issues.md. JSON: `{format, filter, page, pages, total, tasks[{number, markdown, url}], prev, next}`.
**task/<n>.md**: one issue's task (`## SNAG-n · …` + Store, Problem, Expected, Element, Measured, links, Done when).
JSON: `{format, number, markdown, issueUrl}`. Both include the Figma, Snagboard and hub issue links.

**screen/<key>.md**: Key / Step / Category / State, Figma, `## Per platform`, `## Issues` (one line each with the card
URL), then `## Design notes` (B15; section and heading, then the notes grouped by source — `### Labels`, `### Notes`,
`### Dev Mode annotations`, `### Component descriptions`, `### Figma comments` — each line with its Figma node link).
Shared component notes are not repeated: a `### Shared component notes` list links each (`S1 · <component> ·
<app>/c/<key>/notes.md`). The JSON twin carries `designContext` (own notes) and `sharedNotes` (the shared notes it uses).
**issue/<n>.md** ends with `## Screen design notes` (the same list).

**notes.md** (Shared notes): `## S1 · <component> · 43 screens`, the text, the Figma node link and the screens (key
· name · screen page URL), once per shared component note of the project. JSON twin: `{ sharedComponentNotes }`.

**activity.md**: the §5 activity lines, newest first, by day, paged like issues; header says the `since` used.

**rounds.md**: table Round · Started · Opened · Resolved · Persisting, then the current round's re-check progress per
platform.

**guide/** pages: `rules.md` (the §5 data dictionary), `glossary.md` (SPEC §1 terms), `formats.md` (`snag-changes@1`
and `snag-suggestions@1` with one example each), `catalogue.md` (active catalogue features: name, kind, vendor, match
keywords, states to check, notes; values that look like keys, tokens or passwords are `[redacted]`).

**data.json**: §5 data.json with `scope.mode = "hub"` (all open issues, full, cards as URLs, the last 7 days of activity).
