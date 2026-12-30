# Reporig Architecture and Module Layout

Runtime and stack: Node.js 20+ native ESM (`"type": "module"`) and `git` CLI with zero external npm runtime dependencies.

## Source layout

1. `skills/reporig/SKILL.md`: Unified `/reporig` operational playbook for Setup Mode (with brownfield front-door audit pause), Update Mode (`managementMode: "full"` and `"audit"`), and `/reporig audit` (4-way post-audit menu).
2. `skills/reporig/references/audit-rubric.md`: Bundled versioned state-of-the-art rubric separating Neutral Core rules (harness compatibility, Three-Tier Progressive Disclosure, rule craft, safety, OSS licensing) from opt-in Agentic Execution Advisories, with per-rule `Meta:` dates and a dated `## Changelog`.
3. `skills/reporig-audit/SKILL.md`: Standalone `/reporig-audit` skill sharing the strictly read-only Scorecard and gated 4-way post-audit menu (Slim refactor via `apply-audit`, Audit-Managed via `preset --mode audit` and `apply`, or handoff to `/reporig` Setup Mode) with zero duplicated scripts or references.
4. `skills/reporig/scripts/`: Deterministic CLI engine:
   1. `cli.mjs`: CLI entrypoint (`inspect`, `audit`, `apply-audit`, `preset` with `--mode full|audit`, `validate`, `apply` with `managementMode: "audit"` and `--agents-md`, `check-upgrades`, `draft-upgrades` and `ack-upgrades` with `--ack-findings`, `check-updates`, `update-skills`, `profiles`).
   2. `rubric.mjs`: Zero-dependency parser for `skills/reporig/references/audit-rubric.md` (`DEFAULT_AUDIT_RUBRIC_PATH`, `parseAuditRubricMarkdown`, `loadAuditRubricMeta`, `getRubricChangedRuleIds`).
   3. `catalog.mjs`: Curated spines, two-tier craft and verification packs, SDLC presets, and condition/stage helpers.
   4. `schema.mjs`: Schema validator, `managementMode` (`"full" | "audit"`) and `audit` metadata normalizer, `buildAuditConfig`, and secret-token exclusion checks for `.agents/reporig.json`.
   5. `inspect.mjs`: Deterministic repository stack, remote, CI, host license, `managementMode`, and brownfield footprint scanner.
   6. `licenses.mjs`: Host and upstream SPDX license detection, compatibility evaluator, path-aware `NOTICE*` extraction, and `.agents/THIRD_PARTY_NOTICES.md` renderer and drift checker.
   7. `audit.mjs`: Rubric-backed Three-Tier Progressive Disclosure, stale-command, `.gitignore` secrets hygiene, license compliance, `advisories[]`, and `acknowledgedFindings` analyzer.
   8. `render-agents-md.mjs`: Fenced `AGENTS.md` renderer, `## Context map` scaffolder, and Tier 1 budget checker.
   9. `render-references.mjs`: Conditional `.agents/references/*` generator (`spine-precedence.md`, `playwright-e2e.md`, `linear-cli-shim.md`, `linear-cli.mjs`).
   10. `skills-manager.mjs`: Shallow git pack cloner, multi-layout `SKILL.md` discoverer, self-vendorer (including `references/audit-rubric.md`), per-skill/file license notice manager, and `.claude/skills` bridge manager.
   11. `profiles.mjs`: Portable user preference profile manager (`~/.config/reporig/profiles.json`, full-setup profiles only).
   12. `upgrades.mjs`: Upgrade advisory evaluator (`rubric-update:<version>` with `changedRuleIds`, `managementMode: "audit"` filtering), live signal and license drift detector, and draft config builder (`ackFindings`).
   13. `templates/linear-cli.mjs`: Zero-dependency Linear GraphQL CLI copied into target repositories when `includeCliFallback` is enabled.
5. `tests/`: Node built-in test suites (`node --test tests/*.test.mjs`) covering schema, inspection, licensing, audit, audit modes (`audit-modes.test.mjs`), rendering, references, Linear CLI, skill vendoring, profiles, upgrades, tarball packaging, E2E CLI flows, and skill compliance.
6. `plugin.json` and `.claude-plugin/plugin.json`: Antigravity and Claude Code plugin manifests.
