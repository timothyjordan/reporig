# Reporig Architecture and Module Layout

Runtime and stack: Node.js 20+ native ESM (`"type": "module"`) and `git` CLI with zero external npm runtime dependencies.

## Source layout

1. `skills/reporig/SKILL.md`: Unified `/reporig` operational playbook for Setup Mode, Update Mode, and `/reporig audit`.
2. `skills/reporig-audit/SKILL.md`: Standalone read-only `/reporig-audit` skill evaluating repositories against Three-Tier Progressive Disclosure.
3. `skills/reporig/scripts/`: Deterministic CLI engine:
   1. `cli.mjs`: CLI entrypoint (`inspect`, `audit`, `preset`, `validate`, `apply`, `check-upgrades`, `draft-upgrades`, `ack-upgrades`, `check-updates`, `update-skills`, `profiles`).
   2. `catalog.mjs`: Curated spines, two-tier craft and verification packs, SDLC presets, and condition/stage helpers.
   3. `schema.mjs`: Schema validator, defaults normalizer, and secret-token exclusion checks for `.agents/reporig.json`.
   4. `inspect.mjs`: Deterministic repository stack, remote, CI, host license, and brownfield footprint scanner.
   5. `licenses.mjs`: Host and upstream SPDX license detection, compatibility evaluator, path-aware `NOTICE*` extraction, and `.agents/THIRD_PARTY_NOTICES.md` renderer and drift checker.
   6. `audit.mjs`: Three-Tier Progressive Disclosure and license compliance analyzer for Tier 1 budgets, section sizes, pointers, skill diagnostics, and third-party notices.
   7. `render-agents-md.mjs`: Fenced `AGENTS.md` renderer, `## Context map` scaffolder, and Tier 1 budget checker.
   8. `render-references.mjs`: Conditional `.agents/references/*` generator (`spine-precedence.md`, `playwright-e2e.md`, `linear-cli-shim.md`, `linear-cli.mjs`).
   9. `skills-manager.mjs`: Shallow git pack cloner, multi-layout `SKILL.md` discoverer, self-vendorer, per-skill/file license notice manager, and `.claude/skills` bridge manager.
   10. `profiles.mjs`: Portable user preference profile manager (`~/.config/reporig/profiles.json`).
   11. `upgrades.mjs`: Upgrade advisory evaluator, live signal and license drift detector, and draft config builder.
   12. `templates/linear-cli.mjs`: Zero-dependency Linear GraphQL CLI copied into target repositories when `includeCliFallback` is enabled.
4. `tests/`: Node built-in test suites (`node --test tests/*.test.mjs`) covering schema, inspection, licensing, audit, rendering, references, Linear CLI, skill vendoring, profiles, upgrades, tarball packaging, E2E CLI flows, and skill compliance.
5. `plugin.json` and `.claude-plugin/plugin.json`: Antigravity and Claude Code plugin manifests.
