# Formats: package, snag report, suggestions

Three file formats connect Snagboard to the outside world. They are contracts: change them only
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
  "colors": [ { "hex": "#C5587A", "name": "Raspberry", "uses": 12, "kinds": ["text", "fill", "stroke"] } ],
  "fonts":  [ { "family": "Gotham", "style": "Medium", "weight": 500, "size": 14, "lineHeightPx": 14,
                "letterSpacingPx": 1, "name": "Font Group/Fonts/Bold", "uses": 9 } ]
}
```

- `layers` = visible named frames/instances/components up to depth 4 (for element-name suggestions); skip auto names matching `/^(Frame|Group|Rectangle|Vector|Ellipse|Line) ?\d*$/i`.
- Colours include solid fills and strokes of visible nodes (hex uppercase `#RRGGBB`; opacity separate). Gradients/images are not listed.

### Image rules
- Default export: PNG from Figma at scale 2, converted to WebP quality 90.
- If `height × 2 > 16000` use scale 1; if `height > 16000` keep PNG (WebP max is 16383 px).
- Thumbs: 240 px wide WebP q80, cropped to max 480 px high from the top.

---

## 2. Snag report — `export.md` (format `snag-report@3`)

Made for humans and for an AI agent (Cursor/Claude) that creates Jira tickets. Keep exactly this shape:

````markdown
# Snag report — <project name>
- Project: <app url>/p/<slug>
- Figma: <figmaUrl>
- Exported: 2026-12-03 14:20 UTC · Round 2 · Filter: status=open
- Counts: 31 open (P1 4 · P2 19 · P3 8)

<!-- snag-report@3 -->

## <Category name>

### SNAG-12 · P2 · PDP - DEFAULT › Price — wrong colour
- **Snag ID:** SNAG-12            (stable; use as Jira label `snag-<slug>-12`)
- **Status:** open · Round created: 1            (overall: open while any platform is open)
- **Platforms:** iOS open (last confirmed: round 2) · Android resolved
- **Screen:** PDP - DEFAULT (state: Default) · step 41
- **Assignee:** Ben            (only when set)
- **Element:** Price
- **Type:** Colour            (only when set: Colour · Font · Spacing · Missing · Copy · Layout · Behaviour)
- **Where:** design pin at 41% / 12%            (or "build shot box …")
- **Expected (design specs):** Gotham Medium 14/14 · #542338 (Cherry Cocoa)     (the issue's stored Expected; else a text layer under the pin)
- **Description:**
  > Price shows in black in the app; design uses Cherry Cocoa.
- **Links:** [Open in Snagboard](<url>/p/<slug>/s/101-530?issue=12) · [Figma frame](<figmaLink>) · [Crop image](<url>/api/p/<slug>/issues/12/crop.png)
- **Jira:** — (or ABC-123)
- **Replies:** 2 (latest: "Still there on build 1.4.2" — Anna)
````

Title line format: `SNAG-<n> · <severity> · <screen displayName> › <element> — <first line of body, max 80 chars>`.

Changes from `@2`: new **Type** line; **Expected** comes from the issue's stored `expectedSpecs` (the element it was
created over, SPEC §6.2) — a layer reads `image-VGallery · 430×500` — and falls back to the text layer under the
pin/box centre as before; letter spacing (`· ls 1`) is included when it isn't 0.

Changes from `@1` to `@2`: the `Last confirmed` part of **Status** moved into **Platforms** (one entry per platform the issue
is on, with its own status and last confirmed round); new **Assignee** line; links carry `?platform=` (the filter's
platform, else the issue's first). With a `platform` filter, the header's Filter shows it and only issues on that
platform are listed.

### 2.1 Developer tasks — `snag-tasks@2` (Send to… → fix-in-cursor)

Data only (the instructions are in `prompts/send/fix-in-cursor.md`). One task per issue:

````markdown
# Developer tasks — <project name>
- Project: <app url>/p/<slug>
- Exported: 2026-12-03 14:20 UTC · Round 2 · Filter: status=open
- Platforms: iOS, Android
- Tasks: 12

<!-- snag-tasks@2 -->

## Task 1 — SNAG-12 · P2 · PDP - DEFAULT › Price
- **Screen:** PDP - DEFAULT (state: Default) · step 41
- **Platform:** iOS (open), Android (resolved)
- **Element:** Price
- **Type:** Colour            (only when set)
- **Where:** design pin at 41% / 12%
- **Expected (design specs):** Gotham Medium 14/14 · #542338 (Cherry Cocoa)     (else "— (see the Figma frame)")
- **Problem:**
  > Price shows in black in the app; design uses Cherry Cocoa.
- **Figma frame:** <figmaLink>
- **Crop image:** <url>/api/p/<slug>/issues/12/crop.png?platform=ios
- **Issue link:** <url>/p/<slug>/s/101-530?issue=12&platform=ios
- **Assignee:** Ben            (only when set)
- **Latest reply:** Still there on build 1.4.2 — Anna            (only when there is one)
````

### 2.2 Jira CSV and JSON export

- `export.csv` columns: `Summary, Description, Priority, Component, Labels, Labels, Labels, Snag ID, Platform, Screen,
  Figma link, Snag link, Image link`. `Component` is the issue type label (`Colour`, `Font`…; empty when none). The
  three `Labels` hold `snag-<slug>-<n>`, `ios`, `android` (empty when not on it).
- `export.json` is `snag-export@3` (schema in `shared/export-schema.ts`). `@3` adds issues' `type` (`colour`, `font`,
  `spacing`, `missing`, `copy`, `layout`, `behaviour` or `null`) and `expectedSpecs` (the stored element, see SPEC §4,
  or `null`). `@2` added project `platforms`, screens' `buildShots`/`reviewed` per platform, issues' `platforms[]`,
  `assignee`, `lastSentAt`, `lastSentTo`, and `counts.byPlatform`.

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
