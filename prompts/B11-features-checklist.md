# B11 — Features, integrations & states checklist

**Model** Opus 5.5 · **Effort** high · **Plan mode ON** (show the `docs/SPEC.md` and `docs/PACKAGE-FORMAT.md` diffs first).
**Read**: `docs/SPEC.md`, `PROGRESS.md` decisions, `docs/PACKAGE-FORMAT.md`, `docs/API.md`, `docs/PACKAGER.md`.

## Goal
Nothing gets skipped during snagging, with minimal extra clicks: a team-wide catalogue of features, modules, flows and
integrations, detected on every screen from Figma names, with a per-project checklist (status and states per platform)
that shows up in the step view, dashboard, exports and Send to….

## Step 1 — Spec first
Update `docs/SPEC.md` (§1, §2, §4, §6, §6.1, §6.2, §8, new §8.1 Features page, §8.2 Catalogue, §8.3 Detection, §9,
§9.1, §10, §11) and `docs/PACKAGE-FORMAT.md` (annotations `components[]`, `snag-report@4`, `snag-tasks@3`, CSV,
`snag-export@4`, new `snag-features@1`, new `snag-catalogue@1` + Excel columns). Show the diffs in the plan.

## Features
1. **Feature catalogue** (team-wide, DB): name, kind (feature | integration | module | flow), vendor, match rules,
   states to check, notes, active. Seeded on first run from `shared/feature-catalogue.seed.json` (from the real Figma
   file; unsure entries `notes: "verify"`). `/catalogue` (team): list, search, edit, add, deactivate, Export JSON,
   Import from Excel/CSV (browser parse, column mapping, preview with create/update counts, merge by name, never deletes).
2. **Packager + package format** (additive, still version 1): annotations gain optional `components[]`
   `{nodeId, name, componentName, variant, box}` — visible instances, depth ≤ 6. No matching in the packager.
3. **Matching in the app**: on import and via Re-detect (team) → `feature_occurrences`. Import wizard step "Features"
   after Screens (detected count + unmapped component names: Map · Create · Ignore). Old projects: "Refresh design data".
4. **Project Features page** `/p/[slug]/features`: grouped by kind; where it appears, status pills per platform, states
   progress, open issues, notes, assignee; expandable checklist; filters; add feature / attach to screen; auto "Has issues".
5. **Step view**: feature chips + drawer, `F` feature outlines, new issues inside a feature box get `featureId`.
6. **Dashboard, exports, Send to…**: coverage per platform, not-checked list, most issues; Feature in CSV/JSON/MD,
   Jira label `feature-<key>`; dev-handoff can group by feature; new `feature-checklist` template.

## Tests
Unit: rule matching (component vs instance vs frame name, case/spacing), merge-by-name import, auto "Has issues".
Playwright: import sample with components → Features step maps an unmapped name → Features page shows it; set iOS Works /
Android Has issues; tick a state; `F` outlines; issue inside a feature box gets linked; export contains Feature.
Extend the sample package generator with components.

## Done when
- SPEC, PACKAGE-FORMAT, API, PACKAGER and the send templates are current.
- Migration `0006` generated and applied to a test database; lint, typecheck, unit (incl. DB) and e2e green.
- Hand-off per `CLAUDE.md` as "B11:", including the Excel columns the catalogue import expects.
