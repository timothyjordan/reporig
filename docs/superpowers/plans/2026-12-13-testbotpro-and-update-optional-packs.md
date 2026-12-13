# Implementation Plan: TestBotPro Curated Pack, `AGENTS.md` Rule, and Update Mode Optional Pack Discovery (`TJ-2323`)

Spec: `docs/superpowers/specs/2026-12-13-testbotpro-and-update-optional-packs-design.md`
Linear issue: `TJ-2323`
Branch: `feat/testbotpro-pack-and-update-options`

## Task 1: Catalog entry (`timothyjordan/testbotpro`) and `hasJsTs` condition

- **Files:** `skills/reporig/scripts/catalog.mjs`, `tests/schema.test.mjs`, `tests/inspect.test.mjs`
- **Changes:**
  1. Add `case 'hasJsTs': return langs.includes('js-ts');` to `matchesCatalogCondition` in `skills/reporig/scripts/catalog.mjs`.
  2. Add `'timothyjordan/testbotpro'` to `CURATED_SKILLS` as Tier 1 `kind: 'verification'`, `suggestWhen: 'always'`, `defaultWhen: 'hasJsTs'`, `choiceGroup: null`, `license: { spdx: 'Apache-2.0', hasLicenseFile: true, hasNoticeFile: true, notes: '...' }`, `includePaths: ['skills/testbotpro/**', 'SKILL.md']`, `excludePaths: []`, `skillNames: ['testbotpro']`.
  3. Add unit tests in `tests/schema.test.mjs` covering `matchesCatalogCondition('hasJsTs', ...)` and the `timothyjordan/testbotpro` catalog entry and license metadata.
- **Verification:** `node --test tests/schema.test.mjs tests/inspect.test.mjs tests/licenses.test.mjs tests/skills-manager.test.mjs`
- **Commit:** `feat(catalog): add timothyjordan/testbotpro Tier 1 verification pack and hasJsTs condition (TJ-2323)`

## Task 2: `AGENTS.md` Rule 4 (`Verification oracle`) wiring

- **Files:** `skills/reporig/scripts/render-agents-md.mjs`, `tests/render-agents-md.test.mjs`
- **Changes:**
  1. Add `hasTestbotpro: packSources.has('timothyjordan/testbotpro')` in `computeReferenceFlagsFromNormalized`.
  2. In `buildWorkflowRulesSection`, append the concise `testbotpro` test-authoring, bug-triage, and commit directive to Rule 4 whenever `flags.hasTestbotpro` is `true` (preserving unchanged Rule 4 output when absent and keeping managed `AGENTS.md` within the 85-line budget).
  3. Add black-box spec tests in `tests/render-agents-md.test.mjs` verifying Rule 4 with and without `timothyjordan/testbotpro`, across `verificationOracle` modes and alongside `e2eTool: 'playwright'`, and asserting zero `.agents/references/testbotpro-workflow.md` references.
- **Verification:** `node --test tests/render-agents-md.test.mjs tests/render-references.test.mjs`
- **Commit:** `feat(render): wire vendored testbotpro guidance into AGENTS.md Rule 4 (TJ-2323)`

## Task 3: Retire legacy decoupling advisory and add `availableOptionalPacks` to `check-upgrades`

- **Files:** `skills/reporig/scripts/upgrades.mjs`, `skills/reporig/scripts/cli.mjs`, `tests/upgrades.test.mjs`, `tests/cli-e2e.test.mjs`
- **Changes:**
  1. Remove `2026-11-13-decouple-testbotpro` from `UPGRADE_ADVISORIES` in `skills/reporig/scripts/upgrades.mjs`.
  2. Implement `collectAvailableOptionalPacks` in `upgrades.mjs` and include `availableOptionalPacks` in `evaluateRepoUpgrades` return value and `handleCheckUpgrades` JSON output in `skills/reporig/scripts/cli.mjs` without modifying `hasRecommendations` or `pendingEvaluatedIds`.
  3. Update and expand `tests/upgrades.test.mjs` and `tests/cli-e2e.test.mjs` to test:
     1. `cli.mjs preset` includes `timothyjordan/testbotpro` on JS/TS repos with compatible host licenses, omits it on non-JS repos (Go/Python), and omits it on `GPL-2.0-only` JS/TS repos.
     2. JS/TS repos without `testbotpro` receive `signal:curated-skill:timothyjordan/testbotpro` in `vetoItems`; non-JS repos do not.
     3. `availableOptionalPacks` surfaces `timothyjordan/testbotpro` on non-JS repos and on JS/TS repos after vetoing it (`previouslyDeclined: true`), excludes installed packs and packs currently in `vetoItems` or `questionnaireItems`, includes `licenseCompatibility`, and keeps `hasRecommendations: false` when no upgrades are pending.
     4. Legacy `0.1.0` repos with `timothyjordan/testbotpro` keep the pack instead of removing it while still pruning stale `.agents/references/testbotpro-workflow.md` via `drift:managed-files`.
- **Verification:** `node --test tests/upgrades.test.mjs tests/cli-e2e.test.mjs`
- **Commit:** `feat(upgrades): retire testbotpro removal advisory and expose availableOptionalPacks in check-upgrades (TJ-2323)`

## Task 4: Playbook (`SKILL.md`), `README.md`, landing site metadata, dogfood sync, and compliance tests

- **Files:** `skills/reporig/SKILL.md`, `README.md`, `site/src/data/reporig-meta.mjs`, `tests/skill-compliance.test.mjs`, `tests/landing-site.test.mjs`, `.agents/reporig.json`, `AGENTS.md`, `.agents/skills/testbotpro/*`, `.agents/skills/reporig/*`, `.agents/THIRD_PARTY_NOTICES.md`
- **Changes:**
  1. Update `skills/reporig/SKILL.md` Stage 1 Bucket B (add `timothyjordan/testbotpro`) and Update Mode Step 2/Step 3 (document `availableOptionalPacks` and explicit optional pack picker flow).
  2. Update `README.md` Stage 1 Core packs and Update Mode Step 3 summary.
  3. Update `site/src/data/reporig-meta.mjs` `CORE_GROUP_BUCKETS` to list `'timothyjordan/testbotpro'` under `'Prose and testing'`.
  4. Update `tests/skill-compliance.test.mjs` (update neutrality assertion to allow curated `timothyjordan/testbotpro` while preserving strict `noEmDashes` neutrality, assert `availableOptionalPacks` documentation in `SKILL.md`, and include the new spec and plan files in the prose/secret hygiene list) and `tests/landing-site.test.mjs`.
  5. Dogfood the update in `timothyjordan/reporig` via a temporary scratch draft config and `node skills/reporig/scripts/cli.mjs apply --cwd . --config <tmp-draft>` so `.agents/skills/testbotpro/`, `.agents/skills/reporig/`, `.agents/THIRD_PARTY_NOTICES.md`, `AGENTS.md`, and `.agents/reporig.json` are synced and verified (`hasRecommendations: false`).
- **Verification:** `npm run build && REQUIRE_SITE_DIST=1 npm test`
- **Commit:** `docs(skill,site): document testbotpro pack, optional update picker, and sync dogfood rig (TJ-2323)`
