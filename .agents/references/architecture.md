# Reporig Architecture and Module Layout

Runtime and stack: Node.js 20+ native ESM (`"type": "module"`) and `git` CLI with zero external npm runtime dependencies.

## Source layout

1. `skills/reporig/SKILL.md`: Unified `/reporig` operational playbook for Setup Mode, Update Mode, and `/reporig audit`.
2. `skills/reporig-audit/SKILL.md`: Standalone read-only `/reporig-audit` skill evaluating repositories against Three-Tier Progressive Disclosure.
3. `skills/reporig/scripts/`: Deterministic CLI engine:
   1. `cli.mjs`: CLI entrypoint (`inspect`, `audit`, `preset`, `validate`, `apply`, `check-upgrades`, `draft-upgrades`, `ack-upgrades`, `check-updates`, `update-skills`, `profiles`).
   2. `catalog.mjs`: Curated spines, two-tier craft and verification packs, SDLC presets, and condition/stage helpers.
   3. `schema.mjs`: Schema validator, defaults normalizer, and secret-token exclusion checks for `.agents/reporig.json`.
   4. `inspect.mjs`: Deterministic repository stack, remote, CI, and brownfield footprint scanner.
   5. `audit.mjs`: Three-Tier Progressive Disclosure analyzer for Tier 1 budgets, section sizes, pointers, and skill diagnostics.
   6. `render-agents-md.mjs`: Fenced `AGENTS.md` renderer, `## Context map` scaffolder, and Tier 1 budget checker.
   7. `render-references.mjs`: Conditional `.agents/references/*` generator (`spine-precedence.md`, `playwright-e2e.md`, `linear-cli-shim.md`, `linear-cli.mjs`).
   8. `skills-manager.mjs`: Shallow git pack cloner, multi-layout `SKILL.md` discoverer, self-vendorer, and `.claude/skills` bridge manager.
   9. `profiles.mjs`: Portable user preference profile manager (`~/.config/reporig/profiles.json`).
   10. `upgrades.mjs`: Upgrade advisory evaluator, live signal detector, and draft config builder.
   11. `templates/linear-cli.mjs`: Zero-dependency Linear GraphQL CLI copied into target repositories when `includeCliFallback` is enabled.
4. `tests/`: Node built-in test suites (`node --test tests/*.test.mjs`) covering schema, inspection, audit, rendering, references, Linear CLI, skill vendoring, profiles, upgrades, tarball packaging, E2E CLI flows, and skill compliance.
5. `plugin.json` and `.claude-plugin/plugin.json`: Antigravity and Claude Code plugin manifests.
