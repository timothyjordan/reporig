# Check for Reporig Improvements on Update Design (`TJ-1965`)

## Intent and Why

When `reporig` evolves (shipping improved `AGENTS.md` and `.agents/references/*` templates, deprecating legacy packs or reference files, shifting preset recommendations, or adding new configuration options), repositories that were rigged earlier should not stay silently frozen on outdated conventions. At the same time, running `/reporig` in Update Mode must respect intentional maintainer customizations and never re-nag users on every update about recommendations they already declined.

This project adds a deterministic upgrade and improvement check to `/reporig` Update Mode so existing repositories learn what changed in `reporig` (and in detected repository signals) since their last setup or update, review single-target recommendations via a quick **line-item veto list**, answer multi-option additions via a **targeted questionnaire**, and record evaluated advisories in `.agents/reporig.json`.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Detect changes to `reporig` (improvements, deprecations, changed recommendations, and new options) plus newly emerged repository signals and managed-file template drift since the repository was last set up or updated.
  2. Check upstream `timothyjordan/reporig` at the **start** of Update Mode so repositories running an older self-vendored `.agents/skills/reporig/` copy can refresh `reporig` first before evaluating upgrade recommendations, while still working offline against the local `<skill-dir>`.
  3. Present single-target recommendations (`kind: "veto"`) as a numbered `[x]` line-item veto list that the user can accept in one shot or selectively turn off by item number/ID.
  4. Present multi-choice additions or shifted options (`kind: "questionnaire"`) as a targeted questionnaire covering only the newly relevant questions.
  5. Track evaluated advisory and signal IDs in `.agents/reporig.json` (`evaluatedUpgrades`) and stamp the active `REPORIG_VERSION` on `cli.mjs apply` (and `cli.mjs ack-upgrades`) so vetoed items and declined setup signals do not re-prompt on future `/reporig` runs.
  6. Keep all upgrade detection and draft generation 100% deterministic in zero-dependency Node.js (`skills/reporig/scripts/upgrades.mjs` + `cli.mjs`).
- **Non-Goals:**
  1. Parsing raw `git log` commits or `CHANGELOG.md` prose with an LLM at runtime.
  2. Re-running the full 3-stage Setup Mode interview during routine updates (use `/reporig reset` for a full re-interview).
  3. Modifying the protected `skills/reporig/scripts/templates/linear-cli.mjs` file.
- **Anti-Goals:**
  1. Flagging intentional Setup Mode customizations (such as picking `local-test-before-pr` or `linear`) as drift when `reporig`'s recommendation for that field did not change.
  2. Repeatedly nagging a repository about a recommendation or repository signal after the user already declined it at setup time or vetoed it during a prior update.
  3. Silently mutating `.agents/reporig.json` or `AGENTS.md` during headless/non-interactive Update Mode runs without explicit caller instructions.
  4. Having `cli.mjs update-skills` overwrite `reporigVersion` or `evaluatedUpgrades` before `check-upgrades` has been reviewed.

## Constraints

- **Runtime and dependencies:** Node.js 20+ native ESM (`"type": "module"`) and `git` CLI with zero external npm dependencies.
- **Distribution parity:** Everything needed to evaluate and apply upgrades must live inside `skills/reporig/` so npm tarballs (`npx reporig`), plugin installs, and repo-vendored `.agents/skills/reporig/` copies behave identically without needing `reporig`'s own `.git` history.
- **Backward compatibility:** Existing `.agents/reporig.json` files without `evaluatedUpgrades` must remain schema-valid, and existing CLI subcommands (`inspect`, `preset`, `validate`, `apply`, `check-updates`, `update-skills`) must preserve their flag and JSON output contracts (including `inspectRepo` top-level keys).
- **Neutrality and hygiene:** `skills/reporig/SKILL.md` and `README.md` must remain strictly neutral (zero hardcoded `testbotpro` or `noEmDashes` callouts), and all repository files must contain zero em dashes, zero spaced hyphens, and zero secret tokens, keeping managed `AGENTS.md` blocks within `<= 110` lines.
- **Protected paths:** Do not modify `skills/reporig/scripts/templates/`.

## Approaches Considered

1. **Approach A (Selected): Deterministic upgrade catalog (`upgrades.mjs`) + live template/signal diff in `cli.mjs`, after checking upstream `reporig` first.**
   1. *How it works:* Ships a declarative `UPGRADE_ADVISORIES` registry in `skills/reporig/scripts/upgrades.mjs` alongside automatic detectors for managed-file template drift and newly detected repository signals, backed by `evaluatedUpgrades: string[]` in `.agents/reporig.json` and a self-update check at Step 1 of Update Mode.
   2. *Trade-off:* Requires adding a small declarative entry in `upgrades.mjs` whenever `reporig` ships a deprecation, recommendation shift, or new option, in exchange for 100% deterministic, offline-capable, unit-testable behavior that respects vetoes permanently.
2. **Approach B (Rejected): Pure preset/catalog diff against `buildConfigFromPreset` only.**
   1. *Why rejected:* Cannot distinguish *"reporig changed its recommendation"* from *"the user intentionally customized this setting during Setup Mode"*, and cannot express deprecations, rationale prose, or structured new-option questionnaires cleanly.
3. **Approach C (Rejected): Runtime `git log` / `CHANGELOG.md` synthesis by the agent.**
   1. *Why rejected:* Fails offline and in npm/vendored installs lacking `.git` history, leaks non-actionable internal commits, and delegates migration logic to non-deterministic LLM interpretation.

## Decisions Confirmed by User

1. **Line-item veto list for changed recommendations:** Improvements, deprecations, and shifted recommendations with a clear target state appear in a numbered line-item veto list where the user can accept all at once or turn specific items off.
2. **Questionnaire format for multi-choice options:** Items that require choosing among options appear in a targeted questionnaire format rather than being forced into a yes/no toggle.
3. **Selected architecture:** Approach A (`upgrades.mjs` deterministic registry + live template/signal diff + upstream self-check first + `evaluatedUpgrades` persistence).

## Detailed Technical Specification

### 1. Schema and Baseline Watermark (`skills/reporig/scripts/schema.mjs`, `cli.mjs`)

- **`.agents/reporig.json` `evaluatedUpgrades` field (`schema.mjs`):**
  1. Optional array of non-empty strings (`evaluatedUpgrades?: string[]`).
  2. When omitted in raw JSON, `validateConfig` normalizes `evaluatedUpgrades` to `[]`.
  3. When provided, `validateConfig` rejects non-arrays or entries that are not non-empty strings (`"evaluatedUpgrades must be an array of non-empty strings."`), trims entries, deduplicates them, and sorts them lexicographically.
  4. `buildConfigFromPreset(presetId, partialOverrides)` accepts optional `overrides.evaluatedUpgrades` (defaulting to `[]` when called in isolation without repo inspection so pure schema callers remain minimal) while `cli.mjs preset` passes `evaluatedUpgrades: collectBaselineEvaluatedIds(cwd, inspection)` so every new Setup Mode draft starts with all currently registered `UPGRADE_ADVISORIES` IDs plus all currently active signal/hygiene IDs pre-recorded.
- **Version stamping on `apply` vs `update-skills` (`cli.mjs`):**
  1. Fix `handleApply` so persisted `.agents/reporig.json` always sets `reporigVersion: REPORIG_VERSION` (instead of retaining stale `config.reporigVersion` from an older release) alongside `updatedAt` and `evaluatedUpgrades`.
  2. Keep `handleUpdateSkills` scoped strictly to `skills.packs` and `updatedAt` (leaving `reporigVersion` and `evaluatedUpgrades` unchanged) so refreshing `.agents/skills/reporig` in Update Mode Step 1 never masks unreviewed `reporig` upgrades before Step 2 (`check-upgrades`) runs.

### 2. Upgrade Registry and Live Detectors (`skills/reporig/scripts/upgrades.mjs`)

Create `skills/reporig/scripts/upgrades.mjs` exporting:
- `UPGRADE_ADVISORIES`: ordered array of declarative `reporig` evolution entries.
- `compareSemver(versionA, versionB)`: strict `major.minor.patch` comparator returning `-1`, `0`, or `1` (returning `null` if either input is not valid `X.Y.Z`).
- `collectBaselineEvaluatedIds(cwd, inspection, advisories = UPGRADE_ADVISORIES)`: returns sorted unique IDs combining all `advisories.map((a) => a.id)` plus any signal/hygiene detector IDs currently active on `(cwd, inspection)` so Setup Mode records what was already present at initial setup.
- `evaluateRepoUpgrades({ cwd, rawConfigObject, config, inspection, advisories = UPGRADE_ADVISORIES })`: pure read-only evaluator returning `{ previousReporigVersion, currentReporigVersion, versionChanged, hasRecommendations, vetoItems, questionnaireItems, pendingEvaluatedIds }`.
- `draftUpgradedConfig({ cwd, rawConfigObject, config, inspection, accept = 'all', veto = [], answers = {}, advisories = UPGRADE_ADVISORIES })`: pure config builder applying accepted `vetoItems` and `questionnaireItems` choices, merging `pendingEvaluatedIds` into `evaluatedUpgrades`, stamping `reporigVersion: REPORIG_VERSION`, validating via `validateConfig`, and returning `{ config: validatedConfig, acceptedVetoIds, vetoedIds, answeredQuestions, requiresApply, requiresSkillSync, externalActions }`.

#### 2.1 Evaluation Eligibility Rules (Preventing Repeat Nags and Retroactive Noise)

Given `rawConfigObject` (parsed JSON on disk before default normalization) and normalized `config`:
1. `hasExplicitEvaluatedField = Array.isArray(rawConfigObject?.evaluatedUpgrades)`.
2. `alreadyEvaluated = new Set(config.evaluatedUpgrades)`.
3. An advisory in `UPGRADE_ADVISORIES` is **already evaluated** if either condition holds:
   1. `alreadyEvaluated.has(advisory.id)`, OR
   2. `!hasExplicitEvaluatedField && advisory.introducedIn !== 'unreleased' && compareSemver(config.reporigVersion, advisory.introducedIn) !== null && compareSemver(config.reporigVersion, advisory.introducedIn) >= 0` (meaning a pre-`evaluatedUpgrades` config was already generated by a `reporig` version at or after `advisory.introducedIn`).
4. Every unseen `advisory` has its `advisory.id` added to `pendingEvaluatedIds` (whether `appliesWhen(config, inspection)` returns `true` or `false`), and surfaces in `vetoItems` (when `advisory.kind === 'veto'`) or `questionnaireItems` (when `advisory.kind === 'questionnaire'`) if and only if `advisory.appliesWhen(config, inspection)` returns `true`.
5. Live signal/hygiene detectors (`signal:*`, `hygiene:*`) check `!alreadyEvaluated.has(detectorId)`. When their repo condition holds and `detectorId` is not in `alreadyEvaluated`, they add `detectorId` to `pendingEvaluatedIds` and emit a `vetoItem` (`trackInEvaluated: true`). If the user vetoes the item, `detectorId` still enters `evaluatedUpgrades` so it will not fire again.
6. Live managed-file drift (`drift:managed-files`) checks live disk state (`AGENTS.md`, `CLAUDE.md`, `.gitignore`, and `.agents/references/*` including any existing files in `LEGACY_MANAGED_REFERENCE_FILES`) against `applyAgentsMd`, `applyClaudeMd`, `computeGitignoreUpdate`, and `renderReferenceFiles(config)`. When any file differs, it emits `id: "drift:managed-files"` in `vetoItems` with `trackInEvaluated: false`, `changesConfig: false`, `requiresApply: true`, and a specific summary of which files changed or will be pruned. Whenever any config-mutating upgrade item or manual edit runs `cli.mjs apply`, `cli.mjs apply` deterministically renders all managed files from the resulting config; vetoing `drift:managed-files` skips `cli.mjs apply` when no config changes are being applied.

#### 2.2 Initial `UPGRADE_ADVISORIES` Entries (`v0.1.0` -> `v0.1.1`)

1. **`2026-11-13-decouple-testbotpro`** (`kind: "veto"`, `category: "deprecation"`, `introducedIn: "0.1.1"`):
   1. **Condition (`appliesWhen`):** `config.skills.packs.some((p) => p.source === 'timothyjordan/testbotpro')`.
   2. **Title:** `Remove legacy default timothyjordan/testbotpro pack`
   3. **Rationale:** `timothyjordan/testbotpro was decoupled from curated defaults in v0.1.1; keep it (veto this item) only if you intentionally want it as a custom write-in pack.`
   4. **Transform:** Filters `timothyjordan/testbotpro` out of `skills.packs` (setting `requiresSkillSync: true` so `cli.mjs apply` prunes its vendored skill directory).
2. **`2026-11-13-neutral-no-em-dashes`** (`kind: "veto"`, `category: "recommendation-change"`, `introducedIn: "0.1.1"`):
   1. **Condition (`appliesWhen`):** `config.sdlc.writingStyle.noEmDashes === true`.
   2. **Title:** `Disable writingStyle.noEmDashes preset default`
   3. **Rationale:** `Em-dash punctuation avoidance was removed as a baked-in preset default in v0.1.1; veto this item if your repository intentionally enforces that house style.`
   4. **Transform:** Sets `sdlc.writingStyle.noEmDashes = false`.
3. **`2026-11-13-universal-harnesses`** (`kind: "questionnaire"`, `category: "recommendation-change"`, `introducedIn: "unreleased"`):
   1. **Condition (`appliesWhen`):** `config.harnesses.length > 0 && config.customHarnesses.length === 0`.
   2. **Title:** `Universal harness layout`
   3. **Question:** `config.providers.issues.id === 'linear'` ? `How should this repository adopt the universal harness layout and Linear CLI fallback?` : `Adopt universal harness layout across all coding agents?`
   4. **Rationale:** `reporig now configures AGENTS.md, CLAUDE.md, and .claude/skills universally without maintaining a per-repo harnesses list, and gates the bundled Linear CLI fallback on providers.issues.includeCliFallback.`
   5. **Options:**
      1. When `config.providers.issues.id === 'linear'`:
         1. `universal-with-cli-fallback` (`recommended: true` when `config.harnesses.includes('antigravity') || config.providers.issues.includeCliFallback === true`): Universal layout with bundled Linear CLI fallback (`harnesses: []`, `includeCliFallback: true`).
         2. `universal-mcp-only` (`recommended: true` when `!config.harnesses.includes('antigravity') && config.providers.issues.includeCliFallback !== true`): Universal layout without Linear CLI fallback (`harnesses: []`, `includeCliFallback: false`).
         3. `keep-current` (`recommended: false`): Keep current harnesses configuration unchanged.
      2. When `config.providers.issues.id !== 'linear'`:
         1. `universal-layout` (`recommended: true`): Adopt universal harness layout (`harnesses: []`; `CLAUDE.md` and `.claude/skills` link automatically).
         2. `keep-current` (`recommended: false`): Keep current harnesses configuration unchanged.

#### 2.3 Live Signal and Hygiene Detectors (`kind: "veto"`)

1. **`signal:curated-skill:<source>`** (for each entry in `CURATED_SKILLS`):
   1. Fires when `Boolean(inspection[skill.defaultWhen])` is `true` and `source` is not in `config.skills.packs`.
   2. Transform appends `{ source, url: skill.url, kind: skill.kind, installedDirs: [], commitSha: null, installedAt: null }` to `skills.packs` (`requiresSkillSync: true`).
2. **`signal:playwright-e2e`**:
   1. Fires when `inspection.hasPlaywright === true` and `config.sdlc.e2eTool === 'none'`.
   2. Transform sets `sdlc.e2eTool = 'playwright'` (and sets `project.commands.testE2e = inspection.commands.testE2e` if `config.project.commands.testE2e === null` and `inspection.commands.testE2e` is non-null).
3. **`signal:ci-provider:<inspection.ciProvider>`**:
   1. Fires when `['github-actions', 'gitlab-ci', 'circleci'].includes(inspection.ciProvider)` and `['local-only', 'none'].includes(config.providers.ci.id)`.
   2. Transform sets `providers.ci = { id: inspection.ciProvider, customName: null, notes: null }`.
4. **`signal:command:<slot>:<detectedCmd>`** (for `slot` in `['install', 'dev', 'build', 'lint', 'typecheck', 'testUnit', 'testE2e']`):
   1. Fires when `inspection.commands[slot]` is non-null and `config.project.commands[slot] === null` (skipping `testE2e` if already covered by `signal:playwright-e2e` in the same run so the user never sees duplicate items for `testE2e`).
   2. Transform sets `project.commands[slot] = inspection.commands[slot]`.
5. **`hygiene:eslint-ignore`**:
   1. Fires when `checkEslintIgnoreHygiene(cwd)` returns a non-null warning string.
   2. Emits `changesConfig: false`, `requiresApply: false`, `externalAction: "Add '.agents/**' to ignores in <detectedEslintFile>"`.

### 3. New CLI Subcommands (`skills/reporig/scripts/cli.mjs`)

Expand `SUBCOMMANDS` with three focused subcommands:

1. **`check-upgrades --cwd <repo>`:**
   1. Read-only; loads and validates `<repo>/.agents/reporig.json`, runs `inspectRepo(cwd)`, and outputs `{ ok: true, previousReporigVersion, currentReporigVersion, versionChanged, hasRecommendations, vetoItems, questionnaireItems, pendingEvaluatedIds }`.
   2. Exits `1` with structured JSON error if `<repo>/.agents/reporig.json` is missing/invalid or `<repo>/AGENTS.md` has a malformed fence.
2. **`draft-upgrades --cwd <repo> [--accept <all|none|ids>] [--veto <ids>] [--answer <itemId=optionId> ...] [--out <draft-json>]`:**
   1. Read-only inside `<repo>` (writes zero repository files).
   2. `--accept` defaults to `'all'` (`'all'`, `'none'`, or comma-separated `vetoItems` IDs). `--veto` accepts comma-separated `vetoItems` IDs to exclude from `'all'`; combining `--veto` with an explicit `--accept` value other than `'all'`, or passing any unknown ID, exits `1` with `CliError`.
   3. `--answer` (`multiple: true` string flag in `itemId=optionId` format): required for each active item in `questionnaireItems` unless `--accept none` is passed with zero `--answer` flags (which keeps current values for all questionnaire items). Unknown `itemId` or `optionId` throws `CliError` exit `1`.
   4. When `--out <path>` is passed: rejects `<path>` with `CliError` exit `1` if `path.resolve(path)` equals `path.resolve(cwd, '.agents', 'reporig.json')` (enforcing the scratch-file rule in code), writes normalized `result.config` JSON to `<path>`, and writes `{ ok: true, draftPath, acceptedVetoIds, vetoedIds, answeredQuestions, requiresApply, requiresSkillSync, externalActions }` to stdout.
   5. When `--out` is omitted: writes `result.config` JSON directly to stdout (matching `cli.mjs preset`).
3. **`ack-upgrades --cwd <repo>`:**
   1. Used when the user vetoes all recommendations (so `requiresApply` is `false` and `AGENTS.md` / `.agents/references/*` must not be modified) while still persisting `pendingEvaluatedIds` into `<repo>/.agents/reporig.json`.
   2. Merges `pendingEvaluatedIds` into `currentConfig.evaluatedUpgrades`, sets `reporigVersion: REPORIG_VERSION` and `updatedAt`, validates, writes `<repo>/.agents/reporig.json`, and outputs `{ ok: true, reporigJsonPath, reporigVersion, addedEvaluatedIds, evaluatedUpgrades }`.

### 4. Updated Playbook (`skills/reporig/SKILL.md`, `README.md`, and Dogfood Config)

Update `## Update Mode (mode === "update")` in `skills/reporig/SKILL.md`:
1. **Step 1 (Check upstream updates and sync self-vendored `reporig` first when outdated):**
   1. Run `node <skill-dir>/scripts/cli.mjs check-updates --cwd <repo>`.
   2. If `updates` contains `source === "timothyjordan/reporig"` with `hasUpdate: true`, inform the user (`currentSha` -> `remoteSha`) and ask to refresh `.agents/skills/reporig` first via `node <skill-dir>/scripts/cli.mjs update-skills --cwd <repo> --packs timothyjordan/reporig`. When updated, set `<skill-dir>` to `<repo>/.agents/skills/reporig` for the rest of the run so `check-upgrades`, `validate`, and `apply` use the newly fetched rules.
2. **Step 2 (Evaluate `reporig` improvements, deprecations, and new options):**
   1. Run `node <skill-dir>/scripts/cli.mjs check-upgrades --cwd <repo>`.
   2. Present a concise summary of `currentConfig` (`sdlc.preset`, `sdlc.prGate`, `harnesses`, `providers`, installed `skills.packs`, and `previousReporigVersion` -> `currentReporigVersion`).
   3. If `vetoItems` is non-empty, present them as a numbered `[x]` **line-item veto list** (`title`, `rationale`, `recommendedAction`) so the user can accept all with a single "yes" or turn specific items off by number.
   4. If `questionnaireItems` is non-empty, ask each item in **questionnaire format** using its structured `options` (recommended option first).
3. **Step 3 (Additional manual changes, deterministic draft preview, and apply or ack):**
   1. Ask: *"Do you want to change any other part of your workflow, SDLC gates, providers, harnesses, or selected skills?"*
   2. If any upgrade item (`requiresApply: true`), questionnaire selection, or manual edit is being applied:
      1. Build `<draft-json>` outside `<repo>/.agents/reporig.json` via `node <skill-dir>/scripts/cli.mjs draft-upgrades --cwd <repo> [--veto <ids> | --accept <ids|none>] [--answer <id=optionId> ...] --out <draft-json>`, and layer any requested manual edits onto `<draft-json>` (never editing `<repo>/.agents/reporig.json` in place prior to `apply`).
      2. Run `node <skill-dir>/scripts/cli.mjs validate --config <draft-json>` and `node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> --dry-run`, surfacing warnings (`appendedToUnfencedFile`, `eslintWarning`, budgets).
      3. Run `node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> --skip-skills` when `skills.packs` and `skills.spinePrecedence` are unchanged (`requiresSkillSync: false`), or omit `--skip-skills` when `skills.packs` or `skills.spinePrecedence` changed. Remove `<draft-json>` after `apply` succeeds, and apply any accepted `externalActions` (such as adding `.agents/**` to ESLint `ignores`).
   3. Else if `hasRecommendations` was `true` and the user vetoed all `requiresApply` items with zero manual edits:
      1. Apply any accepted `externalActions` if present, then run `node <skill-dir>/scripts/cli.mjs ack-upgrades --cwd <repo>` so vetoed IDs are saved in `.agents/reporig.json` without mutating `AGENTS.md` or `.agents/references/*`.
4. **Step 4 (Remaining upstream skill pack updates):**
   1. Using the `check-updates` report (or re-running `node <skill-dir>/scripts/cli.mjs check-updates --cwd <repo>` if `skills.packs` changed in Step 3), present remaining packs with `hasUpdate: true`, plus `harnessNotes` and `externalLockCheck` when non-null.
   2. Ask which outdated packs to update and run `node <skill-dir>/scripts/cli.mjs update-skills --cwd <repo> --packs <comma-separated-sources>` (noting `timothyjordan/reporig` in selective `--packs` if it was not already updated in Step 1, or omitting `--packs` to refresh all).

Update **Non-Interactive and Autonomous Invocations**, the **`.agents/reporig.json` Reference Example**, the **Anti-Rationalization Table**, **Red Flags**, `README.md`, and re-sync this repository's dogfooded `.agents/reporig.json` (`reporigVersion` + `evaluatedUpgrades` keeping `noEmDashes: true` intact).

## Builder Calls (For Review)

1. **Dual baseline eligibility (`evaluatedUpgrades` + `introducedIn` semver):** Configs created after this change track exact advisory and signal IDs in `evaluatedUpgrades`, while pre-existing configs that omit `evaluatedUpgrades` also compare `config.reporigVersion` against `advisory.introducedIn` so `v0.1.1` repos are not retroactively prompted about `v0.1.0` -> `v0.1.1` changes while `v0.1.0` repos are.
2. **Setup-time signal recording:** `cli.mjs preset` pre-populates `evaluatedUpgrades` with both registered advisory IDs and currently active repo signal IDs so declining a recommended skill or command during initial Setup Mode is respected on future updates.
3. **Read-only `check-upgrades` + scratch-enforced `draft-upgrades` + targeted `ack-upgrades`:** Separating `check-upgrades`, `draft-upgrades --out <draft-json>`, and `ack-upgrades` keeps inspection non-mutating, enforces the scratch-file rule in code, and lets users veto every recommendation without touching `AGENTS.md` while still persisting their vetoes.
4. **Keep `update-skills` out of `reporigVersion` / `evaluatedUpgrades`:** Refreshing `.agents/skills/reporig` in Update Mode Step 1 leaves `reporigVersion` and `evaluatedUpgrades` untouched until Step 2 (`check-upgrades`) and Step 3 (`apply` or `ack-upgrades`) complete.

## What Is Left to the Builder

1. Exact helper decomposition between `cli.mjs` (`computeGitignoreUpdate`, `checkEslintIgnoreHygiene`, `inferRepoHarnesses`) and `upgrades.mjs` so shared pure helpers are exported without duplication.
2. Unit and E2E test structure in `tests/upgrades.test.mjs`, `tests/cli-e2e.test.mjs`, `tests/schema.test.mjs`, `tests/pack.test.mjs`, and `tests/skill-compliance.test.mjs`, covering `v0.1.0` -> `v0.1.1+` upgrades, veto persistence across subsequent runs, questionnaire answers, newly added repo signals vs setup-declined signals, self-update-before-upgrade-check ordering, and scratch-path enforcement on `draft-upgrades --out`.
