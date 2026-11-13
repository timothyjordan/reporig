# Check for Reporig Improvements on Update Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add deterministic upgrade, deprecation, recommendation-shift, and repository-signal checks to `/reporig` Update Mode with a line-item veto list for single-target recommendations, a targeted questionnaire for multi-choice options, and `evaluatedUpgrades` persistence (`TJ-1965`).

**Architecture:** Extend `.agents/reporig.json` in `schema.mjs` with optional `evaluatedUpgrades: string[]`, build a zero-dependency declarative upgrade registry and live drift/signal evaluator in `skills/reporig/scripts/upgrades.mjs`, and wire `check-upgrades`, `draft-upgrades`, and `ack-upgrades` (plus `preset` baseline recording and `apply` version stamping) into `skills/reporig/scripts/cli.mjs`. Update `skills/reporig/SKILL.md` and `README.md` so Update Mode checks and refreshes self-vendored `timothyjordan/reporig` first, presents `vetoItems` as a numbered `[x]` line-item veto list and `questionnaireItems` as a targeted questionnaire, and persists vetoes without re-nagging on future runs.

**Tech Stack:** Node.js 20+ native ESM (`node:fs`, `node:path`, `node:util`, `node:test`, `node:assert/strict`), `git` CLI, zero external npm dependencies.

**Spec:** `docs/superpowers/specs/2026-11-13-reporig-update-improvements-design.md`

## Global Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM and `git` CLI only.
- Everything required to evaluate and apply upgrades must live inside `skills/reporig/` so npm tarballs (`npx reporig`), plugin installs, and repo-vendored `.agents/skills/reporig/` copies behave identically without `reporig`'s `.git` history.
- Existing `.agents/reporig.json` files without `evaluatedUpgrades` must remain schema-valid (normalizing `evaluatedUpgrades` to `[]`), and existing CLI subcommands (`inspect`, `preset`, `validate`, `apply`, `check-updates`, `update-skills`) must preserve their flag and JSON contracts (including `inspectRepo` top-level keys and `parseConfigFile` return keys).
- `skills/reporig/SKILL.md` and `README.md` must remain strictly neutral (zero hardcoded `testbotpro`, `"no em dashes"`, or `writingStyle.noEmDashes` callouts).
- Zero em dashes (`\u2014`), zero spaced hyphens (`\x20--?\x20`), and zero secret tokens across all repository source, docs, dogfooded artifacts, and tests; managed `AGENTS.md` blocks must remain within `<= 110` lines.
- Do not modify `skills/reporig/scripts/templates/`.
- Pre-commit gate: `npm test` must pass with zero failures before every commit.

## Review Focus

1. **Malformed `AGENTS.md` fence markers during `check-upgrades` or `draft-upgrades`:** If `<repo>/AGENTS.md` has an unclosed, reversed, or duplicate `reporig` fence marker, `evaluateRepoUpgrades` throws a descriptive fence error that `cli.mjs` turns into a structured `{ ok: false, error }` exit `1` response rather than an uncaught stack trace, while an unfenced maintainer `AGENTS.md` cleanly reports `drift:managed-files` (tested in Task 1 `tests/upgrades.test.mjs` and Task 2 `tests/cli-e2e.test.mjs`).
2. **Preserving Linear Antigravity shim vs neutral harness inference on `2026-11-13-default-harnesses-check`:** A `0.1.0` config with `harnesses: ['claude-code', 'antigravity']` and `providers.issues.id: 'linear'` marks `keep-current` as `recommended: true` so the repository's Linear CLI shim is not accidentally dropped, while a `github-issues` config marks `repo-inferred` as `recommended: true` (tested in Task 1 `tests/upgrades.test.mjs`).
3. **Removing `timothyjordan/testbotpro` prunes both vendored skill folders and legacy `testbotpro-workflow.md`:** Accepting `2026-11-13-decouple-testbotpro` sets `requiresSkillSync: true` and `requiresApply: true`, and applying the resulting draft removes `timothyjordan/testbotpro` from `.agents/reporig.json`, deletes `.agents/skills/testbotpro`, and prunes `.agents/references/testbotpro-workflow.md` (tested in Task 1 `tests/upgrades.test.mjs` and Task 2 `tests/cli-e2e.test.mjs`).
4. **Vetoing all recommendations via `ack-upgrades` vs accepting config changes while vetoing `drift:managed-files`:** Accepting any config-mutating item sets `requiresApply: true` even when `drift:managed-files` is vetoed, whereas vetoing all items (`--accept none`) sets `requiresApply: false` and `cli.mjs ack-upgrades` persists `evaluatedUpgrades` and `reporigVersion` in `.agents/reporig.json` without modifying `AGENTS.md` byte-for-byte (tested in Task 1 `tests/upgrades.test.mjs` and Task 2 `tests/cli-e2e.test.mjs`).
5. **Path-traversal / relative-path bypass on `draft-upgrades --out`:** Passing `--out <cwd>/.agents/../.agents/reporig.json` or relative `.agents/reporig.json` to `cli.mjs draft-upgrades` exits `1` before writing so `<repo>/.agents/reporig.json` and its `previousPacks` state cannot be overwritten prior to `cli.mjs apply` (tested in Task 2 `tests/cli-e2e.test.mjs`).

---

### Task 1: Schema `evaluatedUpgrades` Support and Deterministic Upgrade Engine (`upgrades.mjs`)

**Files:**
- Modify: `skills/reporig/scripts/schema.mjs:122-214,234-241,619-676`
- Create: `skills/reporig/scripts/upgrades.mjs`
- Test: `tests/schema.test.mjs`, `tests/upgrades.test.mjs`

**Interfaces:**
- Consumes:
  1. `REPORIG_VERSION`, `CURATED_SKILLS` from `skills/reporig/scripts/catalog.mjs`
  2. `buildConfigFromPreset(presetId, partialOverrides)`, `validateConfig(raw)` from `skills/reporig/scripts/schema.mjs`
  3. `applyAgentsMd({ existingContent, config })`, `applyClaudeMd({ existingContent, includeClaudeBridge })` from `skills/reporig/scripts/render-agents-md.mjs`
  4. `MANAGED_REFERENCE_FILES`, `LEGACY_MANAGED_REFERENCE_FILES`, `renderReferenceFiles(config)` from `skills/reporig/scripts/render-references.mjs`
- Produces:
  1. `validateConfig(raw)` in `schema.mjs`: validates optional `raw.evaluatedUpgrades` (array of non-empty strings; rejects non-arrays or blank/non-string entries with `'evaluatedUpgrades must be an array of non-empty strings.'`), trims, deduplicates, and lexicographically sorts entries into `value.evaluatedUpgrades` (defaulting to `[]` when omitted).
  2. `buildConfigFromPreset(presetId, partialOverrides)` in `schema.mjs`: includes `evaluatedUpgrades: Array.isArray(overrides.evaluatedUpgrades) ? [...new Set(overrides.evaluatedUpgrades.map((id) => String(id).trim()).filter(Boolean))].sort() : []` on returned config objects.
  3. Shared pure helpers exported from `skills/reporig/scripts/upgrades.mjs` (so `cli.mjs` imports them without duplicating logic or triggering CLI `main()`):
     1. `computeGitignoreUpdate(existingContent) -> { shouldUpdate: boolean, content: string }`
     2. `detectEslintIgnoreTarget(cwd) -> { fileName: string, warning: string, externalAction: string } | null` and `checkEslintIgnoreHygiene(cwd) -> string | null`
     3. `inferRepoHarnesses(cwd) -> string[]`
  4. Upgrade engine exports in `skills/reporig/scripts/upgrades.mjs`:
     1. `UPGRADE_ADVISORIES`: ordered array containing `2026-11-13-decouple-testbotpro`, `2026-11-13-neutral-no-em-dashes`, and `2026-11-13-default-harnesses-check`
     2. `compareSemver(versionA, versionB) -> -1 | 0 | 1 | null`
     3. `collectBaselineEvaluatedIds(cwd, inspection, advisories = UPGRADE_ADVISORIES) -> string[]`
     4. `evaluateRepoUpgrades({ cwd, rawConfigObject, config, inspection, advisories = UPGRADE_ADVISORIES }) -> { previousReporigVersion, currentReporigVersion, versionChanged, hasRecommendations, vetoItems, questionnaireItems, pendingEvaluatedIds }`
     5. `draftUpgradedConfig({ cwd, rawConfigObject, config, inspection, accept = 'all', veto = [], answers = {}, advisories = UPGRADE_ADVISORIES }) -> { config, acceptedVetoIds, vetoedIds, answeredQuestions, requiresApply, requiresSkillSync, externalActions }`

- [ ] **Step 1: Write failing unit tests in `tests/schema.test.mjs` and `tests/upgrades.test.mjs`**

1. In `tests/schema.test.mjs`, add tests asserting:
   1. `validateConfig` normalizes omitted `evaluatedUpgrades` to `[]`, trims/deduplicates/sorts `[' signal:b ', 'advisory:a', 'signal:b']` to `['advisory:a', 'signal:b']`, and rejects non-arrays (`evaluatedUpgrades: 'bad'`) or blank entries (`evaluatedUpgrades: ['']`) with `'evaluatedUpgrades must be an array of non-empty strings.'`.
   2. `buildConfigFromPreset('spec-driven')` defaults `evaluatedUpgrades` to `[]` and normalizes `overrides.evaluatedUpgrades` when provided, while `parseConfigFile` preserves its exact `{ exists, valid, errors, config }` return keys.
2. Create `tests/upgrades.test.mjs` covering black-box spec requirements:
   1. `compareSemver` handles `<`, `===`, `>`, and invalid version strings (`null`).
   2. Legacy `0.1.0` config (without `evaluatedUpgrades` in `rawConfigObject`, with `timothyjordan/testbotpro`, `noEmDashes: true`, and `harnesses: ['claude-code', 'antigravity']`) surfaces `2026-11-13-decouple-testbotpro` and `2026-11-13-neutral-no-em-dashes` in `vetoItems` and `2026-11-13-default-harnesses-check` in `questionnaireItems`, marking `keep-current` recommended when `providers.issues.id === 'linear'` and `repo-inferred` recommended when `providers.issues.id === 'github-issues'`.
   3. Pre-existing `0.1.1` config without `evaluatedUpgrades` skips `introducedIn: '0.1.1'` advisories (no retroactive nag), while a synthetic `introducedIn: '0.2.0'` advisory fires.
   4. `collectBaselineEvaluatedIds(cwd, inspection)` records all advisory IDs plus active signal/hygiene IDs so setup-declined signals (`signal:curated-skill:pbakaus/impeccable`, `signal:playwright-e2e`, `signal:command:*`, `hygiene:eslint-ignore`) do not re-fire, whereas a newly emerged signal (for example `hasPlaywright` becoming `true` later or a new `lint` script) fires once and is suppressed once added to `evaluatedUpgrades`.
   5. Managed-file drift (`drift:managed-files`) fires with `trackInEvaluated: false`, `changesConfig: false`, `requiresApply: true` when `AGENTS.md`, `CLAUDE.md`, `.gitignore`, `.agents/references/*`, or legacy `.agents/references/testbotpro-workflow.md` differs from rendered output; throws a descriptive error if `AGENTS.md` has a malformed `reporig` fence; and never enters `pendingEvaluatedIds`.
   6. `draftUpgradedConfig` applies accepted `vetoItems`, excludes `veto` IDs while still recording `pendingEvaluatedIds` in `config.evaluatedUpgrades`, applies `answers` (`repo-inferred`, `keep-current`, `all-common`), sets `requiresSkillSync: true` when `skills.packs` changes, sets `requiresApply: true` when any config change is accepted even if `drift:managed-files` is vetoed, sets `requiresApply: false` on `accept: 'none'`, and rejects unknown IDs, missing questionnaire answers (unless `accept === 'none'` with empty `answers`), or invalid `accept` + `veto` combinations.

- [ ] **Step 2: Run `tests/schema.test.mjs` and `tests/upgrades.test.mjs` to verify they fail**

Run: `node --test tests/schema.test.mjs tests/upgrades.test.mjs`
Expected: FAIL (`upgrades.mjs` does not exist yet and `schema.mjs` does not output `evaluatedUpgrades`).

- [ ] **Step 3: Implement `evaluatedUpgrades` in `skills/reporig/scripts/schema.mjs` and create `skills/reporig/scripts/upgrades.mjs`**

1. In `skills/reporig/scripts/schema.mjs`:
   1. Normalize `evaluatedUpgrades` in `buildConfigFromPreset` (default `[]`, trimmed, deduplicated, sorted when `Array.isArray(overrides.evaluatedUpgrades)`).
   2. Validate `raw.evaluatedUpgrades` in `validateConfig`: when `undefined`, normalize to `[]`; otherwise require `Array.isArray(raw.evaluatedUpgrades)` where every element satisfies `isNonEmptyString`, pushing `'evaluatedUpgrades must be an array of non-empty strings.'` on failure, and returning sorted unique trimmed strings in `value.evaluatedUpgrades`.
2. Create `skills/reporig/scripts/upgrades.mjs`:
   1. Implement and export `computeGitignoreUpdate(existingContent)`, `detectEslintIgnoreTarget(cwd)`, `checkEslintIgnoreHygiene(cwd)`, and `inferRepoHarnesses(cwd)` matching the existing `cli.mjs` behavior byte-for-byte.
   2. Implement `compareSemver(versionA, versionB)` parsing strict `^\d+\.\d+\.\d+$` integers (`null` otherwise).
   3. Define `UPGRADE_ADVISORIES` with the 3 exact `0.1.1` entries from Spec Section 2.2 (`2026-11-13-decouple-testbotpro`, `2026-11-13-neutral-no-em-dashes`, and `2026-11-13-default-harnesses-check`). Each `veto` item returns `{ id, kind: 'veto', category, introducedIn, title, rationale, recommendedAction, changesConfig, requiresApply, requiresSkillSync, trackInEvaluated, externalAction }` and each `questionnaire` item returns `{ id, kind: 'questionnaire', category, introducedIn, title, question, rationale, options }`.
   4. Implement live detectors from Spec Sections 2.1 and 2.3:
      1. `drift:managed-files` (compares `AGENTS.md`, `CLAUDE.md`, `.gitignore`, active `renderReferenceFiles(config)`, and existing files in `[...MANAGED_REFERENCE_FILES, ...LEGACY_MANAGED_REFERENCE_FILES]`; lists drifted/pruned relative paths in `recommendedAction`).
      2. `signal:curated-skill:<source>` for each entry in `CURATED_SKILLS` where `Boolean(inspection[skill.defaultWhen])` is `true` and `source` is absent from `config.skills.packs`.
      3. `signal:playwright-e2e` when `inspection.hasPlaywright === true` and `config.sdlc.e2eTool === 'none'`.
      4. `signal:ci-provider:<inspection.ciProvider>` when `['github-actions', 'gitlab-ci', 'circleci'].includes(inspection.ciProvider)` and `['local-only', 'none'].includes(config.providers.ci.id)`.
      5. `signal:command:<slot>:<cmd>` for `slot` in `['install', 'dev', 'build', 'lint', 'typecheck', 'testUnit', 'testE2e']` when `inspection.commands?.[slot]` is non-null and `config.project.commands[slot] === null` (skipping `testE2e` when `signal:playwright-e2e` is already active in the same evaluation).
      6. `hygiene:eslint-ignore` when `detectEslintIgnoreTarget(cwd)` is non-null (`changesConfig: false`, `requiresApply: false`, `externalAction: target.externalAction`).
   5. Implement `collectBaselineEvaluatedIds`, `evaluateRepoUpgrades`, and `draftUpgradedConfig` per Spec Section 2 (throwing an `Error` with `.errors` array when validation fails or invalid `accept`/`veto`/`answers` arguments are supplied).

- [ ] **Step 4: Run tests to verify Task 1 passes**

Run: `npm test`
Expected: PASS (all existing suites plus new `schema.test.mjs` and `upgrades.test.mjs` tests pass with `0` failures).

- [ ] **Step 5: Commit Task 1**

```bash
git add skills/reporig/scripts/schema.mjs skills/reporig/scripts/upgrades.mjs tests/schema.test.mjs tests/upgrades.test.mjs
git commit -m "feat(engine): add evaluatedUpgrades schema and deterministic upgrades engine (TJ-1965)"
```

---

### Task 2: CLI Upgrade Subcommands (`check-upgrades`, `draft-upgrades`, `ack-upgrades`), Preset Baseline, Apply Version Stamp, and Tarball Check

**Files:**
- Modify: `skills/reporig/scripts/cli.mjs:7-45,123-250,317-359,500-510,655-680,773-842`
- Modify: `tests/pack.test.mjs:25-42`
- Modify: `tests/cli-e2e.test.mjs`

**Interfaces:**
- Consumes: `REPORIG_VERSION` from `catalog.mjs`; `collectBaselineEvaluatedIds`, `evaluateRepoUpgrades`, `draftUpgradedConfig`, `computeGitignoreUpdate`, `checkEslintIgnoreHygiene`, `inferRepoHarnesses` from `skills/reporig/scripts/upgrades.mjs`
- Produces:
  1. `SUBCOMMANDS` in `cli.mjs`: `['inspect', 'preset', 'validate', 'apply', 'check-upgrades', 'draft-upgrades', 'ack-upgrades', 'check-updates', 'update-skills']`
  2. `cli.mjs preset --id <presetId> [--cwd <repo>]`: populates `evaluatedUpgrades` via `collectBaselineEvaluatedIds(cwd, inspection)`
  3. `cli.mjs apply`: stamps `reporigVersion: REPORIG_VERSION` on persisted `.agents/reporig.json` while `cli.mjs update-skills` leaves `reporigVersion` and `evaluatedUpgrades` unchanged
  4. `cli.mjs check-upgrades [--cwd <repo>]`: read-only JSON report `{ ok: true, previousReporigVersion, currentReporigVersion, versionChanged, hasRecommendations, vetoItems, questionnaireItems, pendingEvaluatedIds }`
  5. `cli.mjs draft-upgrades [--cwd <repo>] [--accept <all|none|ids>] [--veto <ids>] [--answer <itemId=optionId> ...] [--out <draft-json>]`: writes normalized config JSON to stdout (when `--out` omitted) or to `<draft-json>` + summary JSON to stdout (rejecting `<draft-json>` when `path.resolve(out)` equals `path.resolve(cwd, '.agents', 'reporig.json')`)
  6. `cli.mjs ack-upgrades [--cwd <repo>]`: merges `pendingEvaluatedIds` into `<repo>/.agents/reporig.json` and stamps `reporigVersion: REPORIG_VERSION` without touching `AGENTS.md`, `CLAUDE.md`, or `.agents/references/*`

- [ ] **Step 1: Add failing E2E and tarball tests in `tests/cli-e2e.test.mjs` and `tests/pack.test.mjs`**

1. In `tests/pack.test.mjs`: add `'skills/reporig/scripts/upgrades.mjs'` to `requiredPaths` and ensure `tests/upgrades.test.mjs` and `skills/reporig/scripts/upgrades.mjs` have zero em dashes and zero spaced hyphens.
2. In `tests/cli-e2e.test.mjs`, add E2E tests covering:
   1. `cli.mjs preset` pre-populates `evaluatedUpgrades` with `UPGRADE_ADVISORIES` IDs plus active repo signal IDs; if the user removes `pbakaus/impeccable` from that Setup Mode draft before `cli.mjs apply`, an immediate `cli.mjs check-upgrades` reports `hasRecommendations: false` (setup-time decline respected), whereas adding `@playwright/test` and a `"lint": "eslint ."` script later surfaces `signal:playwright-e2e` and `signal:command:lint:npm run lint`.
   2. Upgrading a `0.1.0` repo (with `reporigVersion: '0.1.0'`, `timothyjordan/testbotpro` installed in `.agents/skills/testbotpro`, `.agents/references/testbotpro-workflow.md` on disk, `writingStyle.noEmDashes: true`, and `harnesses: ['claude-code', 'antigravity']`):
      1. Running `cli.mjs update-skills --cwd <repo> --packs timothyjordan/reporig --self-url <localRepo>` refreshes `.agents/skills/reporig` while leaving `reporigVersion === '0.1.0'` and `evaluatedUpgrades` empty so `check-upgrades` still sees all `0.1.0` -> `0.1.1` items.
      2. Running `cli.mjs check-upgrades --cwd <repo>` returns `2026-11-13-decouple-testbotpro`, `2026-11-13-neutral-no-em-dashes`, and `drift:managed-files` in `vetoItems`, plus `2026-11-13-default-harnesses-check` in `questionnaireItems`.
      3. Running `cli.mjs draft-upgrades --cwd <repo> --veto 2026-11-13-neutral-no-em-dashes --answer 2026-11-13-default-harnesses-check=repo-inferred --out <scratch>` keeps `noEmDashes: true`, removes `timothyjordan/testbotpro` (`requiresSkillSync: true`, `requiresApply: true`), sets `harnesses: ['claude-code']`, and records all 3 advisory IDs in `evaluatedUpgrades`.
      4. Running `cli.mjs apply --cwd <repo> --config <scratch>` stamps `reporigVersion: REPORIG_VERSION`, prunes `.agents/skills/testbotpro` and `.agents/references/testbotpro-workflow.md`, and a follow-up `cli.mjs check-upgrades --cwd <repo>` returns `hasRecommendations: false` (`vetoItems: []`, `questionnaireItems: []`).
   3. Vetoing everything (`cli.mjs ack-upgrades --cwd <repo>`): leaves `AGENTS.md` untouched byte-for-byte while recording `pendingEvaluatedIds` and `reporigVersion: REPORIG_VERSION` in `.agents/reporig.json` so vetoed advisories/signals do not reappear on the next `check-upgrades`.
   4. Error guards: `draft-upgrades --cwd <repo> --out <repo>/.agents/../.agents/reporig.json` exits `1` without modifying `.agents/reporig.json`; `check-upgrades --cwd <repo>` exits `1` with `{ ok: false }` when `AGENTS.md` has an unclosed `<!-- reporig:start -->` fence.

- [ ] **Step 2: Run `tests/pack.test.mjs` and `tests/cli-e2e.test.mjs` to verify they fail**

Run: `node --test tests/pack.test.mjs tests/cli-e2e.test.mjs`
Expected: FAIL (`Unknown subcommand "check-upgrades"`, `preset` lacks baseline `evaluatedUpgrades`, and `apply` does not stamp `REPORIG_VERSION`).

- [ ] **Step 3: Implement `check-upgrades`, `draft-upgrades`, `ack-upgrades`, `preset` baseline, and `apply` version stamp in `skills/reporig/scripts/cli.mjs`**

1. Import `REPORIG_VERSION` from `./catalog.mjs` and `{ collectBaselineEvaluatedIds, evaluateRepoUpgrades, draftUpgradedConfig, computeGitignoreUpdate, checkEslintIgnoreHygiene, inferRepoHarnesses }` from `./upgrades.mjs` (removing the duplicate helper definitions in `cli.mjs`).
2. Add helper `loadRequiredConfigWithRaw(configPath)` that reads raw parsed JSON alongside `parseConfigFile(configPath)` so `evaluateRepoUpgrades` and `draftUpgradedConfig` know whether `rawConfigObject.evaluatedUpgrades` was explicitly present on disk.
3. Update `handlePreset` to pass `evaluatedUpgrades: collectBaselineEvaluatedIds(cwd, inspection)` into `buildConfigFromPreset`.
4. Update `handleApply` to include `reporigVersion: REPORIG_VERSION` in `finalValidation` (leaving `handleUpdateSkills` unchanged so `update-skills` preserves existing `reporigVersion` and `evaluatedUpgrades`).
5. Implement `handleCheckUpgrades`, `handleDraftUpgrades` (supporting `--cwd`, `--accept`, `--veto`, `--answer` with `multiple: true`, and `--out` with `path.resolve` guard against `<cwd>/.agents/reporig.json`), and `handleAckUpgrades`, and wire all three into `SUBCOMMANDS` and `main(argv)`.

- [ ] **Step 4: Run full test suite to verify Task 2 passes**

Run: `npm test`
Expected: PASS (all unit, pack, and E2E suites green with `0` failures).

- [ ] **Step 5: Commit Task 2**

```bash
git add skills/reporig/scripts/cli.mjs tests/pack.test.mjs tests/cli-e2e.test.mjs
git commit -m "feat(cli): add check-upgrades, draft-upgrades, and ack-upgrades subcommands (TJ-1965)"
```

---

### Task 3: Update Mode Playbook (`SKILL.md`), `README.md`, Dogfood Manifest Sync, and Compliance Suite

**Files:**
- Modify: `skills/reporig/SKILL.md:10-41,119-235`
- Modify: `README.md:72-91`
- Modify: `.agents/reporig.json` (via scratch draft + `cli.mjs apply --cwd . --config <tmp> --skip-skills`)
- Modify: `tests/skill-compliance.test.mjs:108-149,199-290,291-497,498-562`

**Interfaces:**
- Consumes: `check-upgrades`, `draft-upgrades`, `ack-upgrades`, and `REPORIG_VERSION` from Tasks 1 and 2
- Produces:
  1. Updated `skills/reporig/SKILL.md` with 4-step Update Mode (self-update check first -> `check-upgrades` with line-item veto list for `vetoItems` and questionnaire for `questionnaireItems` -> `draft-upgrades`/`apply` or `ack-upgrades` -> remaining skill pack updates), updated Non-Interactive guidance, Reference JSON example (`reporigVersion: "0.1.1"`, `evaluatedUpgrades: []`), Anti-Rationalizations, and Red Flags, with zero `testbotpro` or `noEmDashes` mentions
  2. Updated `README.md` Update Mode summary and CLI reference table documenting `check-upgrades`, `draft-upgrades`, and `ack-upgrades`
  3. Synced dogfood `.agents/reporig.json` matching `REPORIG_VERSION` and baseline `evaluatedUpgrades` (keeping `writingStyle.noEmDashes: true` intact and zero pending upgrades on `cli.mjs check-upgrades --cwd .`)

- [ ] **Step 1: Add failing compliance assertions in `tests/skill-compliance.test.mjs`**

Update `tests/skill-compliance.test.mjs` to assert:
1. `SKILL.md` invokes `node <skill-dir>/scripts/cli.mjs` for all 9 subcommands (`inspect`, `preset`, `validate`, `apply`, `check-upgrades`, `draft-upgrades`, `ack-upgrades`, `check-updates`, `update-skills`).
2. `## Update Mode` in `SKILL.md`:
   1. Runs `check-updates` before `check-upgrades` and refreshes `timothyjordan/reporig` first when outdated so `<skill-dir>` uses the latest upgrade rules.
   2. Instructs presenting `vetoItems` as a numbered line-item veto list and `questionnaireItems` in questionnaire format.
   3. Uses `draft-upgrades` with `--out <draft-json>` outside `<repo>/.agents/reporig.json` (preserving `--skip-skills` keyed on unchanged `skills.packs` and `skills.spinePrecedence`) and runs `ack-upgrades` when all `requiresApply` recommendations are vetoed with zero manual edits.
3. `README.md` documents `check-upgrades`, `draft-upgrades`, and `ack-upgrades` in the CLI reference table and Update Mode section, while keeping zero `testbotpro`, `"no em dashes"`, or `writingStyle.noEmDashes` mentions in both `SKILL.md` and `README.md`.
4. Dogfood `.agents/reporig.json` has `cfg.reporigVersion === REPORIG_VERSION`, non-empty `cfg.evaluatedUpgrades` containing all `UPGRADE_ADVISORIES` IDs, and `evaluateRepoUpgrades` on `REPO_ROOT` reports `hasRecommendations === false`.
5. Prose and secret hygiene check also covers `skills/reporig/scripts/upgrades.mjs`, `tests/upgrades.test.mjs`, `docs/superpowers/specs/2026-11-13-reporig-update-improvements-design.md`, and `docs/superpowers/plans/2026-11-13-reporig-update-improvements.md`.

- [ ] **Step 2: Run `tests/skill-compliance.test.mjs` to verify it fails**

Run: `node --test tests/skill-compliance.test.mjs`
Expected: FAIL (`SKILL.md` and `README.md` do not yet invoke `check-upgrades`, `draft-upgrades`, or `ack-upgrades`, and dogfood `.agents/reporig.json` still has `reporigVersion: "0.1.0"` and no `evaluatedUpgrades`).

- [ ] **Step 3: Update `skills/reporig/SKILL.md`, `README.md`, and re-sync dogfood `.agents/reporig.json`**

1. Update `skills/reporig/SKILL.md` per Spec Section 4:
   1. Mention `check-upgrades`, `draft-upgrades`, and `ack-upgrades` in Core Rule 2 and Non-Interactive guidance (requiring explicit caller instructions before accepting upgrades headlessly, or reporting pending `check-upgrades` items without mutating workflow rules when invoked purely to check updates).
   2. Rewrite `## Update Mode (mode === "update")` into Steps 1 through 4: Step 1 `check-updates` + optional `timothyjordan/reporig` self-refresh first; Step 2 `check-upgrades` with numbered `[x]` line-item veto list for `vetoItems` and questionnaire format for `questionnaireItems`; Step 3 optional manual edits + `draft-upgrades --out <draft-json>` + `validate` + `apply --dry-run` + `apply` (`--skip-skills` when `skills.packs` and `skills.spinePrecedence` are unchanged) or `ack-upgrades` when all `requiresApply` items are vetoed; Step 4 remaining pack `update-skills` (`--packs` noting `timothyjordan/reporig`).
   3. Update the `.agents/reporig.json` Reference Example (`"reporigVersion": "0.1.1"`, `"evaluatedUpgrades": []`), Anti-Rationalization Table (adding why skipping `check-upgrades` or running it before refreshing outdated self-vendored `reporig` misses new advisories), and Red Flags. Keep zero `testbotpro` or `noEmDashes` mentions.
2. Update `README.md` `### Update Mode` and `## Deterministic Engine CLI Reference` with `check-upgrades`, `draft-upgrades`, and `ack-upgrades`.
3. Re-sync dogfood `.agents/reporig.json` in the worktree by running `node skills/reporig/scripts/cli.mjs ack-upgrades --cwd .` (or `draft-upgrades --accept none` + `apply --skip-skills`) so `.agents/reporig.json` records `reporigVersion: "0.1.1"` and baseline `evaluatedUpgrades` while preserving `writingStyle.noEmDashes: true` and byte-identical `AGENTS.md`.

- [ ] **Step 4: Run full test suite to verify 100% green output**

Run: `npm test`
Expected: PASS (all test files and compliance checks pass with `0` failures).

- [ ] **Step 5: Commit Task 3**

```bash
git add skills/reporig/SKILL.md README.md .agents/reporig.json tests/skill-compliance.test.mjs
git commit -m "docs(skill): integrate upgrade veto list and questionnaire into update mode (TJ-1965)"
```
