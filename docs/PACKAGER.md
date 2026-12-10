# Packager — Figma link → `.snagpkg.zip`

A Node CLI in `packager/` that turns a Figma link into a design package. It uses the **Figma REST API**
with a personal access token, is deterministic, and needs no AI. Claude Code runs it for you with
`prompts/USE-01-make-package.md`, but you can run it by hand.

## Commands

```bash
npm run package:scan   -- --url "<figma url>"            # step 1: detect screens, write scan file, print summary
npm run package:build  -- --scan packages/<name>.scan.json  # step 2: export images + annotations, write zip
npm run package:sample                                    # tiny synthetic package for tests (no Figma needed)
```

Options (scan): `--include-archive` (default off), `--exclude "<regex>"` (extra name exclusions, repeatable),
`--label-frame "TYPE"` (name of state-label frames, default `TYPE`), `--device-width 430` (override detection).
Options (build): `--scale 2` (1 or 2), `--token-names tokens.json` (optional name map, see below), `--concurrency 3`,
`--comments` (also put Figma comments pinned inside each screen into its design notes; the token needs the scope
*File comments: Read* (`file_comments:read`) — without it the build prints "Comments skipped: …" and carries on).

The scan file is plain JSON (same shape as the manifest's `screens`/`categories`/`excluded`, without images).
A person (or Claude, after asking) may edit it between scan and build: set `"include": false` on a screen,
rename a category, change `order`. Build uses the edited scan file as truth.

Output: `packages/<file-name-slug>-<page-slug>-<yyyymmdd-hhmm>.snagpkg.zip` plus a printed summary.

**Publishing to the inbox** (unless `--no-publish`): needs `SNAGBOARD_URL`, `TEAM_PASSCODE` and the storage env
(default driver `r2`: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL`, optional `R2_JURISDICTION`; missing
ones are listed and nothing is published). After the zip validates, build
1. checks the app: `GET <SNAGBOARD_URL>/api/inbox` with header `x-snag-passcode` — fails clearly if the app can't be
   reached, the passcode is rejected (`401`) or passcode tries are locked out (`429`, 10 minutes), before uploading anything;
2. uploads the zip through the app's storage adapter (`src/server/storage`, same keys and public URLs as the app) to
   `inbox/<packageId>/<file name>` (content type `application/zip`);
3. registers it with `POST <SNAGBOARD_URL>/api/inbox` (name, createdAt, screens, size, Figma link, public URL). The inbox
   lives in the app's database — whichever database `SNAGBOARD_URL` uses, so a cloud session on the Neon dev branch still
   publishes to production. If registering fails, the uploaded zip is deleted again;
4. prints `Import it: <SNAGBOARD_URL>/import?inbox=<packageId>`.

Any failure exits with code 1 and says where the zip was saved (choose it in the import wizard instead). This is how
packages made in a cloud session reach the app without downloading anything. To publish to a local dev app instead, set
`STORAGE_DRIVER=local` and `SNAGBOARD_URL=http://localhost:3000` (the zip goes to `./.storage`, which the dev app serves).
`packages/` and `.packager-cache/` are git-ignored. Downloads are cached in `.packager-cache/<fileKey>/<version>/`
(per Figma file version, so a changed file never reuses stale data) so a failed run resumes.

## Token

`FIGMA_TOKEN` in `.env.local` (never committed, never printed). Create it in Figma: avatar menu →
Settings → Security → Personal access tokens → scope **File content: Read-only** (and **File comments: Read** only for
`--comments`). The CLI checks it with
`GET /v1/me` first and explains clearly if it is missing, expired or has no access to the file.

## Figma REST calls

1. Parse the URL: `figma.com/design/<key>/…` or `/file/<key>/…`; `/design/<key>/branch/<branchKey>/…` → use
   `branchKey`. `node-id=100-11873` → `100:11873`. No `node-id` → list pages (`GET /v1/files/<key>?depth=1`)
   and exit with "Add a page or section link (right-click the page → Copy link)".
2. `GET /v1/files/<key>/nodes?ids=<root>&depth=2` → root node and its children (+ grandchildren for sections).
   Non-archive SECTION children are then fetched again with `depth=2` so `TYPE` label frames inside sections can be read.
3. Annotations: `GET /v1/files/<key>/nodes?ids=<up to 5 screen ids>` (full depth) — batch of 5, sequential with
   concurrency ≤ 3. The response's `styles` map gives style names for `node.styles.fill` / `node.styles.text`.
4. Images: `GET /v1/images/<key>?ids=<≤10 ids>&format=png&scale=2&use_absolute_bounds=true` (without it, frame
   shadows make renders larger than the frame — 830 px instead of 430 on the example file) → download each S3 URL. If Figma returns a
   null URL or the request times out, retry that id alone, then at scale 1, then report it as a warning.
5. Design context (build, B15): the root is read again exactly like the scan (`depth=2`, then non-archive sections at
   `depth=2`; cached per file version), and note candidates are fetched at full depth (`nodes?ids=` ≤ 20 per call,
   cached) for their text. Dev Mode annotations and component descriptions come from the screens' own nodes responses
   (step 3) — no extra call.
6. With `--comments`: `GET /v1/files/<key>/comments?as_md=true` once per build (not cached: comments change without
   a new file version).
7. Every call: retry on 429/5xx with exponential backoff (respect `Retry-After`), max 5 tries. Clear error text
   for 403 ("token has no access to this file") and 404 ("check the link").

## Detection rules (scan)

Work on the **direct children** of the root (a CANVAS/page or a SECTION). Children of a SECTION child are also
scanned, and that section's name becomes their category. A FRAME root is treated as a single screen.

1. **Candidates**: node type `FRAME`, `COMPONENT` or `INSTANCE`, `visible !== false`.
2. **Device width W** = most common width (rounded) among candidates with height ≥ 600. Override with `--device-width`.
3. **Screen** = candidate with `|width − W| ≤ 2` AND `height ≥ 1.6 × W` AND name does **not** match the default
   exclusions `/^(asset-|module\b|blocks\b|superlistcell|type$|note$|product grid cell|badges)/i` (+ `--exclude`).
   Sections named `/archive/i` are skipped unless `--include-archive`. Screens in sections named
   `/placeholder/i` are detected but get `"include": false` (reason `placeholder section`) so the user can opt in.
   Everything else goes to `excluded` with a reason (`not screen-sized`, `name excluded`, `hidden`, `archive`, `label frame`).
4. **Viewport height H** = most common height among screens (e.g. 932). `phone` = height within ±2 % of H;
   `full` = height > 1.1 × H.
5. **Categories**:
   - Screen inside a SECTION → that section (`source: "section"`).
   - Otherwise **headings** = TEXT children of the root whose bottom edge is above the top of the highest screen.
     A screen's category = the heading with the largest `x` that is ≤ `screen.x + 10` (`source: "heading"`).
   - No heading found → "Uncategorised" (`source: "fallback"`). Categories with no screens are dropped.
   - Category order = by heading `x` (sections: by section `x`, then `y`).
   - Decode HTML entities in names (`&amp;` → `&`).
6. **State label**: label frames = children named exactly `--label-frame` (default `TYPE`, case-insensitive) that
   contain a TEXT node. Label text = the TEXT node's `characters` (fallback: its name). A screen gets the label
   whose frame spans the screen's `x` (`label.x ≤ screen.x + 5 ≤ label.x + label.width`) and sits above it
   (`label.y < screen.y`, nearest one). Otherwise `null`.
7. **Order** within a category: group screens into rows (same row if `|Δy| ≤ 200`), rows top to bottom,
   screens left to right. Project order = categories in order, then that.
8. **Display names**: `figmaName` trimmed; leading `- ` removed. If several screens in the **package** share a
   display name, add the state label in brackets when it makes them unique, else ` (2)`, ` (3)`… by order.
   Example: four frames named `CART` → `CART`, `CART (2)`, `CART (3)`, `CART (4)`.

## Variant pairs (phone vs full length) — build step, after images exist

Position alone is **not** enough (in the example file, `MENU - SHOP` sits right next to `SMART SEARCH - DEFAULT`).
So pairs need both position and a visual check:

1. Candidates: one `full` screen F and one `phone` screen P with the same category, same width,
   `|P.y − F.y| ≤ 200`, `|P.x − F.x| ≤ 2.5 × W`, and equal state labels (or both null).
2. **Similarity**: render both to grayscale at 64 px width. Compare the region from 7 % to 75 % of the
   **phone** height (skips the status bar and bottom tab bars/sticky buttons) against the same region of F.
   `similarity` = Pearson correlation of the two regions, clamped to 0..1 (flat, no-variance regions fall back to
   the mean difference). *Changed on 2026-12-03 (B02):* the original `1 − meanAbsDiff / 255` scored unrelated
   screens of the same app 0.94–0.98 because they share the background colour, so no threshold separated them.
3. Accept if `similarity ≥ 0.90` (constant `VARIANT_THRESHOLD` in `packager/variants.ts`, tuned on the example file — see below).
   Greedy by highest similarity; each screen in at most one pair.
4. Pairs are **suggestions**. The user chooses Full / Phone / Both / Not the same screen in the import wizard.

**Identical duplicates**: screens with the same frame size and dHash Hamming distance 0 → `duplicateGroups`.

## Annotations

Walk each screen's subtree, skipping nodes with `visible === false` (and their children) and nodes fully
outside the frame. Ignore by default: subtrees named `/^(status bar|home indicator|keyboard)$/i`.
- **TEXT** → `texts[]`: box = `absoluteBoundingBox` minus the frame's origin; font from `style`
  (`fontFamily`, `fontPostScriptName`→style fallback, `fontWeight`, `fontSize`, `lineHeightPx`,
  `letterSpacing`, `textCase`); colour = first visible SOLID fill (opacity = `fill.opacity × color.a`).
  If `characterStyleOverrides` has entries → `mixed: true`, use the most used style.
  `styleName` from `node.styles.text` via the response `styles` map.
- **Colours**: solid fills/strokes of all visible nodes, counted; names from `node.styles.fill`/`stroke`
  style names, then from `--token-names`.
- **Fonts**: unique combinations of family/style/size/lineHeight/letterSpacing, counted, named from text styles.
- **Components** (B11, optional key, package `version` stays 1) → `components[]`: visible `INSTANCE` nodes at depth
  1–6 (screen = 0), same visibility / ignored-subtree / frame-intersection rules as layers, not filtered by auto names.
  `componentName` comes from the nodes response's `components` map via `componentId`; when that component belongs to a
  set (`componentSetId` → `componentSets` map) it is the **set** name and `variant` is the component's own name
  (`Type=Reached`), else `variant` is null. The app matches these names against the feature catalogue
  (SPEC §8.3) — the packager never knows about features.

- **Tree** (B16, optional key `tree`, package `version` stays 1) → `tree.nodes[]`: one pre-order walk of the same
  subtree with the same visibility and ignored-subtree rules, but **no depth or type limit** (vectors, boolean ops,
  instances' children). Clipping: the frame, and every ancestor with `clipsContent`, clip the visible box (`vb`, written
  only when it differs from `b`); a node whose visible box is empty is dropped with its subtree. Kind and spec rules in
  PACKAGE-FORMAT §1. Auto layout from `layoutMode`, `paddingTop/Right/Bottom/Left`, `itemSpacing`,
  `primaryAxisAlignItems`, `counterAxisAlignItems`; radius from `rectangleCornerRadii`, else `cornerRadius`; shadows
  from visible `DROP_SHADOW` / `INNER_SHADOW` effects; image fills from `fills[type=IMAGE].scaleMode`; variant props
  from `componentProperties` (VARIANT entries); text align from `style.textAlignHorizontal`. Above 2 MB of JSON for a
  screen the build warns `Screen <name>: element tree is 2.4 MB`. Figma variables are not read (Enterprise API) — names
  come from styles and `--token-names`, as for `colors`.
- **Node links** (app side): `https://www.figma.com/design/<fileKey>/?node-id=<id>` with every `:` → `-` and the id
  URL-encoded, so an instance child `I101:541;12:3` becomes `node-id=I101-541%3B12-3` (the form Figma's own
  "Copy link to selection" produces). The thread also offers the frame link as a fallback. Nested link check on the real
  file: see PROGRESS.md (B16).

## Design context (B15)

Per included screen, written into `annotations/<key>.json` as `designContext` (PACKAGE-FORMAT §1). The packager only
collects text; it never interprets it (feature matching happens in the app, SPEC §8.3).

- **section / heading**: from the scan file's categories — a `section` category gives `section`, a `heading` category
  gives `heading` (the names as they are in the scan file, so edits there win).
- **Labels**: in the screen's container (the root, or the section it sits in), TEXT nodes and frames/groups that contain
  TEXT (their text = the TEXT descendants, top to bottom, joined with " · "), which are not screens, screen candidates
  or notes, whose box ends at most 400 px above the screen's top (`screen.y − 400 ≤ bottom ≤ screen.y + 1`) and overlaps
  the screen's x-range. Top to bottom. Left out: the TEXT node that is the screen's category heading, and a text equal
  to the screen's state label (both are already fields).
- **Notes**: nodes named `/^(notes?|annotations?|sticky|stickies)\b/i` (FRAME, INSTANCE, COMPONENT, GROUP) or of type
  `STICKY`, among the root's and sections' children. A note goes to every screen its box overlaps. One that overlaps
  none and lies between a category's heading and that category's first row of screens is a **category note** (below).
  Otherwise it goes to the nearest screen(s) whose edge is within 300 px (ties within 1 px all get it), so a note between two
  screens isn't repeated on both. Text = `characters` (STICKY) or the TEXT descendants of the note (top to bottom).
- **Category notes** (`category_note`): a note that overlaps no screen, sits in the same container as a category's
  screens, lies vertically between the category heading's bottom and the category's first row (the smallest screen
  `y`; for a `section` category without a heading TEXT node, the section's top) and overlaps the category's column
  horizontally (from min(heading x, leftmost screen x) to the rightmost screen edge, over all the category's scanned
  screens). If several columns qualify, the largest horizontal overlap wins. It goes to every **included** screen of
  that category; `nodeName` = the note's name. The heading is the container's TEXT node whose text equals the category
  name.
- **Dev Mode annotations**: `annotations[]` on the screen node and its visible layers, when the REST response has them
  (the REST API may not return them; then there are none). Text = `label`, else `labelMarkdown`; annotated properties
  are appended (`· shows: fills, width`); `nodeName` = the layer's name.
- **Component descriptions**: for every distinct main component used on the screen (the instances of `components`):
  the component set's `description`, else the component's own; empty ones are skipped; `nodeName` = the component
  (set) name, `nodeId` = the first instance.
- **Comments** (`--comments`): top-level comments whose `client_meta.node_id` is the screen or any node in its subtree,
  or whose `client_meta` point (`x`, `y`) lies inside the screen's box. Replies are appended (`— Reply (handle): text`).
  `author` = the user's handle, `createdAt`, `resolved` = `resolved_at` is set.
- Every text is trimmed and whitespace runs collapsed (line breaks kept), cut to 500 characters (`…`); at most 30 items
  per screen in the order labels → notes → category notes → annotations → components → comments; an exact repeat of an earlier text is
  dropped.

### Optional token-name enrichment (`--token-names tokens.json`)

Figma variable names need the Enterprise Variables API, so they are not read by the CLI. If Claude Code has
the Figma connector, it can call `get_variable_defs` on a few screens and write `tokens.json`:
`{ "Raspberry": "#C5587A", "Font Group/Fonts/Bold": "Font(family: \"Gotham\", style: Medium, size: 14, …)" }`.
The packager maps colour hexes to names (exact match) and fonts by family+style+size.

## Acceptance check on the example file

Example: `https://www.figma.com/design/FauD41mOS2voUVbWCswK0q/Internal-WIP---Sculpted-by-Aimee?node-id=100-11873`
(page "App Design v3"). With default options the scan must give (± 2 where marked ~):

- Device width **430**, viewport height **932**, **~98 screens**, **8 categories**:
  onboarding (4), login / sign up (4), home (8), shop menu (7), plp (product listing page) (7),
  pdp (product display page) (~31), cart & wishlist (~17), profile (~20).
- Excluded include every `TYPE` frame, `Note` instances, all `asset-*`, `Module - …`, `SuperListCell…`,
  `Badges`, `Product Grid Cell / SuperGrid`, and nothing screen-sized from the sections Icons / Apple
  Developer Assets / Android Developer Assets / Styles / Modules. The `archive` section (4 screen-sized frames)
  is skipped.
- 7 more screens are found in the two `Design Placeholder - …` sections (Lock Screen: 5, Shop The Look: 2) and
  are listed with `include: false`.
- `CART` appears 4 times → 4 distinct display names.
- After build, these must hold (tune `VARIANT_THRESHOLD` if not, and write the chosen value in this file):
  - `ACCOUNT - GUEST` phone `101:3019` ↔ full `101:2904` **is** a pair.
  - `MENU - SHOP` `101:2433` ↔ `SMART SEARCH - DEFAULT` `101:2501` is **not** a pair.
  - `PLP - DEFAULT` `101:3140` pairs with at most one of `PLP` `101:3129` / `PLP - RELATED CATEGORIES` `101:3170` / `PLP - FILTER` `101:3236`.

These numbers were measured from the file on 2026-12-03; if the file has changed, report the differences
instead of forcing the numbers.

**Measured in B02 (2026-12-03, file version of 15:56 UTC):** scan = exactly the numbers above (98 screens,
8 categories 4/4/8/7/7/31/17/20, 7 placeholder screens off, 4 archive frames skipped, CART ×4 unique).
Build: 98 screens, 4 pairs, 7 duplicate groups, **8.9 MB**, ~2 min 40 s with a cold cache (Figma returns some 429s
on the spec requests; the retries handle them). `VARIANT_THRESHOLD = 0.90`. Similarities (old mean-diff → correlation):

| Phone ↔ Full | old | new | Pair? |
|---|---|---|---|
| PLP `101:3129` ↔ PLP - DEFAULT `101:3140` | 0.999 | 1.000 | yes |
| BLOGS ↔ BLOGS (2) | 0.998 | 0.999 | yes |
| ACCOUNT - GUEST `101:3019` ↔ `101:2904` | 0.992 | 0.990 | yes |
| MEMBER ↔ MEMBER (2) | 0.980 | 0.960 | yes |
| SMART SEARCH - TYPING ↔ MENU - GIFTING | 0.977 | 0.088 | no |
| SMART SEARCH - DEFAULT `101:2501` ↔ MENU - SHOP `101:2433` | 0.946 | 0.123 | no |
| PLP - FILTER ↔ PLP - DEFAULT | 0.946 | 0.000 | no |
| PLP - RELATED CATEGORIES ↔ PLP - DEFAULT | 0.941 | 0.144 | no |
| Videowise screens (3 candidates) | ≤ 0.72 | ≤ 0.28 | no |

**Measured in B15 (2026-12-10, `--comments --no-publish`, with category notes):** 98 screens, 8.9 MB, ~2 min 35 s
(warm cache). Design context: **all 98 screens** have notes, **154 items**:
- Category notes: **98**. 9 `Note` instances sit under the category headings ("Editable via Support" — login, plp, pdp,
  cart; "Some Content editable via Venn Apps Dashboard" / "editable via Venn Apps Dashboard" — onboarding, home, shop
  menu, profile), so every included screen gets its category's note. The `app icon` note has no category with screens,
  and the 2 notes by the placeholder sections only reach excluded screens.
- Component descriptions: **43** (43 screens), all the same `Product Grid Cell / SuperGrid` text. The app shows it once
  as shared component note **S1** (43 screens).
- Dev Mode annotations: **13** (7 screens: PDP / cart / home slots; several carry Jira links, e.g. PROD-822…828).
- Labels and other notes: **0** (nothing sits within 400 px above a screen; the category headings are excluded).
- Comments: skipped. The token lacks `file_comments:read`, so the build warned "Comments skipped …".

**Measured in B16 (2026-12-10, `--no-publish`):** 98 screens, **9.1 MB** (was 8.9 MB), ~2 min 50 s. Element tree on
**all 98 screens**: **8,762 nodes** (container 3,434 · shape 1,973 · text 1,684 · icon 990 · image 681), median 84 nodes
per screen. Tree JSON is **1.6 MB in total**; the largest screen (`101-17336`) is **68 KB / 376 nodes**, far below the 2 MB
warning, so no warnings. Nested ids check: the PDP accordion chevron `I101:596;101:3980` (PDP - DEFAULT › … › App
Accordion Buttons › PrimeNG Icons v5.0.0) resolves through `GET /v1/files/<key>/nodes`; its app link is
`…/?node-id=I101-596%3B101-3980` (opening it in Figma is checked by a person at hand-off).
