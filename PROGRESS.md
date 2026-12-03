# PROGRESS

Legend: `[ ]` not started · `[~]` in progress / blocked · `[x]` done

## Build prompts (run in order — one per chat)

| | Prompt | Title | Requires | Model | Effort | Plan mode |
|---|---|---|---|---|---|---|
| [ ] | `prompts/B01-foundation.md` | Foundation: app, DB, Blob, auth, deploy | Vercel + Neon + Blob set up (README §2) | Opus 5.5 | high | **on** |
| [ ] | `prompts/B02-packager.md` | Packager CLI (Figma → package) | B01, `FIGMA_TOKEN` in `.env.local` | Opus 5.5 | high | **on** |
| [ ] | `prompts/B03-import.md` | Import wizard + projects | B01, B02 | Opus 5.5 | high | **on** |
| [ ] | `prompts/B04-step-view.md` | Step view, canvas, build shots, specs, navigation | B03 | Opus 5.5 | high | **on** |
| [ ] | `prompts/B05-issues.md` | Issues: pins, boxes, threads, statuses | B04 | Opus 5.5 | high | **on** |
| [ ] | `prompts/B06-map-dashboard.md` | Map modal, dashboard, rounds, re-check | B05 | Sonnet 5.5 | high | off |
| [ ] | `prompts/B07-outputs.md` | Exports, crops, brief, suggestions, Jira keys, API | B06 | Sonnet 5.5 | medium | off |
| [ ] | `prompts/B08-hardening.md` | QA, e2e, edge cases, polish, docs | B07 | Opus 5.5 | high | **on** |

## Usage prompts (any time after the build)

| Prompt | Where to run | Model | Effort |
|---|---|---|---|
| `prompts/USE-01-make-package.md` | Claude Code in this repo | Sonnet 5.5 | medium |
| `prompts/USE-02-review-with-claude.md` | Claude Code (visual review) or claude.ai (triage) | Opus 5.5 | high |
| `prompts/USE-03-jira-from-export.md` | Cursor or Claude with the Jira (Atlassian) connector | Sonnet 5.5 | medium |

## Decisions & deviations
<!-- Claude adds dated notes here: anything that differs from docs/SPEC.md and why. -->

## Log
<!-- Claude adds one line per finished prompt: date · prompt · commit · note -->
