# TestBotPro Curated Pack, `AGENTS.md` Rule, and Update Mode Optional Pack Discovery (`TJ-2323`)

## Intent and Why

`timothyjordan/testbotpro` was previously decoupled from `reporig` in v0.1.1 (`TJ-1963`) because it was still private/unlaunched and `reporig` carried a brittle `.agents/references/testbotpro-workflow.md` template. `testbotpro` is now publicly launched (`v0.10.0`, `Apache-2.0` with root `LICENSE` and `NOTICE`), ships a self-contained Agent Skill at `skills/testbotpro/SKILL.md` (with `references/init.md` and `scripts/stop-testbotpro.mjs`), and implements keyless, spec-only clean-subagent adversarial testing (Vitest + fast-check unit and property tests for JS/TS, plus `e2e-http`, `e2e-browser`, and `e2e-cli` tests for any language).

At the same time, `/reporig` Update Mode currently only surfaces newly added curated packs when `defaultWhen` matches the repository. Opt-in packs (`defaultWhen: null`, or packs whose `defaultWhen` does not match the repo's language, or packs the user previously vetoed) are invisible during `/reporig update` unless the user already knows their exact `<owner>/<repo>` slug.

This design re-integrates `timothyjordan/testbotpro` cleanly into `reporig` as a curated Tier 1 verification pack (default ON for JS/TS, opt-in for other languages), adds concise `AGENTS.md` Rule 4 wiring when installed, retires the legacy `2026-11-13-decouple-testbotpro` removal advisory, and exposes `availableOptionalPacks` in `check-upgrades` so `/reporig update` always offers a discoverable way to toggle optional curated packs (including `timothyjordan/testbotpro`).

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Add `hasJsTs` to `matchesCatalogCondition` in `skills/reporig/scripts/catalog.mjs` (`languages.includes('js-ts')`).
  2. Add `timothyjordan/testbotpro` to `CURATED_SKILLS` as a Tier 1 `kind: "verification"` pack (`suggestWhen: "always"`, `defaultWhen: "hasJsTs"`, `license: { spdx: "Apache-2.0", hasLicenseFile: true, hasNoticeFile: true }`, `includePaths: ["skills/testbotpro/**", "SKILL.md"]`, `skillNames: ["testbotpro"]`).
  3. Enrich `AGENTS.md` Rule 4 (**Verification oracle**) in `skills/reporig/scripts/render-agents-md.mjs` with a concise, deterministic directive pointing agents to the vendored `testbotpro` skill whenever `timothyjordan/testbotpro` is present in `skills.packs`, staying within the `<= 85` managed line budget.
  4. Retire `2026-11-13-decouple-testbotpro` from `UPGRADE_ADVISORIES` in `skills/reporig/scripts/upgrades.mjs` while keeping `testbotpro-workflow.md` in `LEGACY_MANAGED_REFERENCE_FILES` so stale `0.1.0` reference files are still pruned cleanly.
  5. Add `availableOptionalPacks` to `evaluateRepoUpgrades` and `cli.mjs check-upgrades` JSON output (uninstalled `CURATED_SKILLS` matching `suggestWhen` for the repo that are not already proposed in `vetoItems` or `questionnaireItems`) without altering `hasRecommendations`, and update `skills/reporig/SKILL.md` Update Mode Step 3 to offer browsing and toggling those optional packs.
  6. Sync `site/src/data/reporig-meta.mjs`, `README.md`, and dogfooded `.agents/reporig.json` / `AGENTS.md` / `.agents/skills/testbotpro/` / `.agents/THIRD_PARTY_NOTICES.md` in `timothyjordan/reporig`.
- **Non-Goals:**
  1. Reviving `.agents/references/testbotpro-workflow.md` or duplicating `npx testbotpro` CLI flags in `reporig` templates (the vendored `skills/testbotpro/SKILL.md` is the authoritative Tier 2 playbook).
  2. Managing harness-specific hook configs (`.claude/settings.json`, `.agents/hooks.json`, `.cursor/hooks.json`) for `stop-testbotpro.mjs`; users who want the optional stop hook run `/testbotpro init` from the vendored skill.
  3. Modifying protected `skills/reporig/scripts/templates/` files.
- **Anti-Goals:**
  1. Making `availableOptionalPacks` set `hasRecommendations: true` (which would cause endless update noise on clean repositories).
  2. Re-prompting a vetoed `signal:curated-skill:timothyjordan/testbotpro` item in `vetoItems` after the user declines it; declined packs remain reachable on demand in `availableOptionalPacks` instead.
  3. Forcing `timothyjordan/testbotpro` as default ON on non-JS/TS repositories or on `GPL-2.0-only` repositories (where `Apache-2.0` is license-incompatible).

## Constraints

- **Runtime and dependencies:** Node.js 20+ native ESM (`"type": "module"`) and `git` CLI with zero external npm runtime dependencies.
- **Schema backward compatibility:** `schemaVersion` remains `1`. Existing `.agents/reporig.json` files listing `"2026-11-13-decouple-testbotpro"` in `evaluatedUpgrades` remain valid.
- **Managed `AGENTS.md` budget:** Rendered managed block remains deterministic and within `<= 85` managed lines and `<= 16,000` bytes.
- **Prose and secret hygiene:** Zero em dashes (`\u2014`), zero spaced hyphens (`/\x20--?\x20/`), and zero secret tokens across scripts, docs, skills, specs, plans, and tests.
- **Protected paths:** Do not edit `skills/reporig/scripts/templates/`.

## Decisions Confirmed by User

1. **Default selection policy (Option C):** Default ON for JS/TS repositories (`suggestWhen: "always"`, `defaultWhen: "hasJsTs"`), opt-in for other languages.
2. **`AGENTS.md` integration:** Include a concise Rule 4 (**Verification oracle**) directive referencing the vendored `testbotpro` skill whenever `timothyjordan/testbotpro` is in `skills.packs`.
3. **Update Mode discoverability:** Surface `timothyjordan/testbotpro` both via the automatic `signal:curated-skill:timothyjordan/testbotpro` veto item on JS/TS repos and via an always-available optional packs picker (`availableOptionalPacks`) in Update Mode Step 3 on all repos (including non-JS repos and repos that previously declined it).

## Detailed Technical Specification

### 1. Catalog and Condition Helper (`skills/reporig/scripts/catalog.mjs`)

1. Add `'hasJsTs'` to `matchesCatalogCondition(condition, inspection)` returning `langs.includes('js-ts')`.
2. Add `'timothyjordan/testbotpro'` to `CURATED_SKILLS` (Tier 1, immediately before `currents-dev/playwright-best-practices-skill`):
   1. `source`: `'timothyjordan/testbotpro'`
   2. `url`: `'https://github.com/timothyjordan/testbotpro.git'`
   3. `label`: `'TestBotPro Adversarial Testing (timothyjordan/testbotpro)'`
   4. `kind`: `'verification'`
   5. `tier`: `1`
   6. `suggestWhen`: `'always'`
   7. `defaultWhen`: `'hasJsTs'`
   8. `choiceGroup`: `null`
   9. `license`: `{ spdx: 'Apache-2.0', hasLicenseFile: true, hasNoticeFile: true, notes: 'Apache-2.0 with root NOTICE attribution file; requires Node.js 22+ and npx.' }`
   10. `includePaths`: `['skills/testbotpro/**', 'SKILL.md']` (matches the live `skills/testbotpro/` directory via Priority 1 discovery while preserving compatibility with root-`SKILL.md` fixtures)
   11. `excludePaths`: `[]`
   12. `skillNames`: `['testbotpro']`
   13. `description`: `'Keyless spec-only clean-subagent adversarial testing (unit, property, and E2E tests) via npx testbotpro.'`

### 2. `AGENTS.md` Rule 4 Wiring (`skills/reporig/scripts/render-agents-md.mjs`)

1. In `computeReferenceFlagsFromNormalized(cfg)`, add `hasTestbotpro: packSources.has('timothyjordan/testbotpro')`.
2. In `buildWorkflowRulesSection(cfg, flags)`:
   1. When `flags.hasTestbotpro` is `true`, append to Rule 4 (**Verification oracle**) before any `e2eClause`: `' Use the vendored \`testbotpro\` skill to author and update unit, property, and E2E tests from specs (rather than hand-writing against the implementation), triage failures as candidate bugs, and commit generated tests.'`
   2. When `flags.hasTestbotpro` is `false`, Rule 4 output is completely unchanged.
3. Do **not** add any reference file to `MANAGED_REFERENCE_FILES` in `render-references.mjs`. Keep `'testbotpro-workflow.md'` in `LEGACY_MANAGED_REFERENCE_FILES` so legacy `0.1.0` repos still prune stale generated `testbotpro-workflow.md` files on apply.

### 3. Upgrade Advisories and `availableOptionalPacks` (`skills/reporig/scripts/upgrades.mjs`, `skills/reporig/scripts/cli.mjs`)

1. **Retire `2026-11-13-decouple-testbotpro`:**
   1. Remove the `2026-11-13-decouple-testbotpro` entry from `UPGRADE_ADVISORIES`.
   2. Existing repositories that already have `'2026-11-13-decouple-testbotpro'` in `evaluatedUpgrades` continue to validate and run with zero errors.
   3. Legacy `0.1.0` repositories that still have `timothyjordan/testbotpro` in `skills.packs` keep the pack instead of being prompted to remove it; any stale `.agents/references/testbotpro-workflow.md` continues to trigger `drift:managed-files` and prunes cleanly on `apply`.
2. **Automatic JS/TS upgrade signal:**
   1. Existing `detectLiveSignals` and `collectBaselineEvaluatedIds` logic automatically handles `timothyjordan/testbotpro` because `defaultWhen: 'hasJsTs'` and `choiceGroup: null`.
   2. On JS/TS repos with an Apache-2.0-compatible host license that do not have `timothyjordan/testbotpro` installed and have not evaluated `'signal:curated-skill:timothyjordan/testbotpro'`, `evaluateRepoUpgrades` emits `signal:curated-skill:timothyjordan/testbotpro` in `vetoItems`.
   3. On non-JS repos or `GPL-2.0-only` host repos, `signal:curated-skill:timothyjordan/testbotpro` is not emitted in `vetoItems` and is not added to `collectBaselineEvaluatedIds`.
3. **Permanent `availableOptionalPacks` list:**
   1. Add helper `collectAvailableOptionalPacks({ config, inspection, hostLicense, activeVetoIds, activeQuestionnaireIds, alreadyEvaluated })` in `upgrades.mjs`.
   2. Iterates over `CURATED_SKILLS` in catalog order and includes an entry when all of the following hold:
      1. `matchesCatalogCondition(skill.suggestWhen, safeInspection)` is `true`
      2. `!existingPackSources.has(source)`
      3. Not already actively proposed in `activeVetoIds` (`signal:curated-skill:${source}`)
      4. For `skill.choiceGroup === 'postgres'`, not already actively proposed via `'signal:postgres-craft'` in `activeQuestionnaireIds`, and neither Postgres choice pack is installed
   3. Evaluates `evaluateLicenseCompatibility(hostLicense, skill.license, source)` for each candidate and returns structured objects:
      ```json
      {
        "source": "timothyjordan/testbotpro",
        "url": "https://github.com/timothyjordan/testbotpro.git",
        "label": "TestBotPro Adversarial Testing (timothyjordan/testbotpro)",
        "kind": "verification",
        "tier": 1,
        "description": "Keyless spec-only clean-subagent adversarial testing (unit, property, and E2E tests) via npx testbotpro.",
        "suggestWhen": "always",
        "defaultWhen": "hasJsTs",
        "previouslyDeclined": false,
        "license": { "spdx": "Apache-2.0", "hasLicenseFile": true, "hasNoticeFile": true },
        "licenseCompatibility": { "status": "compatible", "code": "compatible", "message": null }
      }
      ```
      (`previouslyDeclined` is `true` when `alreadyEvaluated.has('signal:curated-skill:' + source)` or, for `choiceGroup === 'postgres'`, `alreadyEvaluated.has('signal:postgres-craft')`.)
   4. Include `availableOptionalPacks` in the return object of `evaluateRepoUpgrades` and in the JSON output of `handleCheckUpgrades` in `skills/reporig/scripts/cli.mjs`.
   5. `availableOptionalPacks` never sets `hasRecommendations: true` and never adds IDs to `pendingEvaluatedIds`.

### 4. Playbook, Docs, Site, and Dogfooding

1. **`skills/reporig/SKILL.md`:**
   1. **Stage 1 Bucket B:** List `timothyjordan/testbotpro` (`kind: "verification"`, `Apache-2.0` with `NOTICE`, default ON when `languages` includes `"js-ts"`, opt-in for other languages for `e2e-http`/`e2e-browser`/`e2e-cli`).
   2. **Update Mode Step 3:** Document `availableOptionalPacks` from `check-upgrades`. When `availableOptionalPacks` is non-empty, present an explicit selectable option in Step 3 to browse and add available optional curated packs (showing the count and naming highlighted options such as `timothyjordan/testbotpro` when present, even if `hasRecommendations` is `false` or the pack was previously declined). When the user selects one or more optional packs, add them to `<draft-json>` (surfacing any `licenseCompatibility.status !== "compatible"` warning first and skipping `incompatible` packs unless explicitly confirmed) and apply without `--skip-skills`.
2. **`README.md`:** Include `timothyjordan/testbotpro` in Stage 1 Core packs and note optional curated pack browsing in Update Mode Step 3.
3. **`site/src/data/reporig-meta.mjs`:** Update `CORE_GROUP_BUCKETS` to include `'timothyjordan/testbotpro'` under `'Prose and testing'` alongside `'blader/humanizer'` and `'currents-dev/playwright-best-practices-skill'`.
4. **Dogfooding (`timothyjordan/reporig`):** Apply `timothyjordan/testbotpro` to `timothyjordan/reporig` itself via a temporary draft config and `node skills/reporig/scripts/cli.mjs apply --cwd . --config <tmp-draft>` so `.agents/skills/testbotpro/`, `.agents/THIRD_PARTY_NOTICES.md`, `AGENTS.md` Rule 4, and `.agents/reporig.json` are all dogfooded and verified in sync (`hasRecommendations: false`).
