# Packager — Figma link → `.snagpkg.zip`

```bash
npm run package:scan   -- --url "<figma page or section link>"
npm run package:build  -- --scan packages/<name>.scan.json      # add --no-publish to skip the inbox
npm run package:sample                                            # synthetic package, no Figma needed
```

Needs `FIGMA_TOKEN` (and `SNAGBOARD_URL`, `TEAM_PASSCODE` and the `R2_*` vars — incl. `R2_JURISDICTION` for an EU bucket — to publish) in `.env.local` or the session's
environment. Rules and options: `docs/PACKAGER.md` · format: `docs/PACKAGE-FORMAT.md` §1.

| File | Does |
|---|---|
| `cli.ts` | commands, options, summary output |
| `figma-url.ts` / `figma-client.ts` | link parsing · REST calls with retries and the `.packager-cache/` |
| `detect.ts` | screens, categories, labels, order, names (pure) |
| `annotations.ts` / `tokens.ts` | text/colour/font specs per screen (pure) |
| `images.ts` / `variants.ts` | WebP, thumbs, dHash · phone/full pairs and duplicates |
| `assemble.ts` / `zip.ts` | manifest + files → zip, re-validated with `shared/package-validate.ts` |
| `publish.ts` | check the app, upload to `inbox/<packageId>/` via the storage adapter, register with `POST /api/inbox` (`shared/inbox-schema.ts`) |
| `sample.ts` | the synthetic package (`e2e/fixtures/sample.snagpkg.zip`) |

`fixtures/example-tree.json` is a trimmed node tree of the example file (made with `scan --save-fixture <path>`),
used by `detect.test.ts`.
