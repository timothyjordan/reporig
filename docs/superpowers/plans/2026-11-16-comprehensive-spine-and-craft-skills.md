# Comprehensive Spine, Craft, and Verification Skills Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand `reporig` to 5 lifecycle spines (with per-skill `selectedSkills` line-item filtering and stage-conflict resolution) and an 18-pack two-tier vendor-neutral craft and verification catalog with rich signal-matched defaults, multi-layout `SKILL.md` discovery, URL-deduplicated cloning, and Update Mode Postgres choice (`TJ-1962`).

**Architecture:** Add optional `selectedSkills: string[]` to `skills.packs[]` in `schema.mjs` and `profiles.mjs`, add condition/stage-conflict helpers and the expanded `CURATED_SPINES` + `CURATED_SKILLS` (`owner/repo#subpack` + `tier: 1 | 2`) definitions in `catalog.mjs`, detect `stackSignals` (`hasReact`, `hasReactNative`, `hasPostgres`, `hasSwift`) in `inspect.mjs`, expand `discoverSkillsInClone` (`plugins/`, `plugin/`, top-level `<skill>/SKILL.md`) with URL-deduplicated git operations in `skills-manager.mjs`, and wire signal defaults and `signal:postgres-craft` into `cli.mjs`, `upgrades.mjs`, `SKILL.md`, and `README.md`.

**Tech Stack:** Node.js 20+ native ESM (`node:fs`, `node:path`, `node:child_process`, `node:util`, `node:test`, `node:assert/strict`), `git` CLI, zero external npm dependencies.

**Spec:** `docs/superpowers/specs/2026-11-16-comprehensive-spine-and-craft-skills-design.md`

## Global Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM and `git` CLI only.
- `schemaVersion` remains `1`; existing `.agents/reporig.json` files and `~/.config/reporig/profiles.json` profiles without `selectedSkills` or `#subpack` keys must remain valid.
- Managed `AGENTS.md` blocks must remain deterministic and within `<= 110` lines even when 8 or more craft and verification packs are installed.
- Exclude paid-stack/deployment packs (`deploy-to-vercel`, `vercel-cli-with-tokens`, `vercel-optimize`, `cloudflare/skills`, `supabase` BaaS SDK, `expo` EAS, `stripe/ai`, Azure packs), non-OSI Office folders (`docx`, `pdf`, `pptx`, `xlsx`), author library promos (`golang-samber-*`, `ask-emil`, `ask-sonner`), and test fixtures (`test/fixtures/**`, `tests/fixtures/**`).
- Zero em dashes (`\u2014`), zero spaced hyphens (`/\x20--?\x20/`), and zero secret tokens across all scripts, docs, skills, specs, plans, dogfooded artifacts, and tests.
- Do not modify `skills/reporig/scripts/templates/`.
- Pre-commit gate: `npm test` must pass with zero failures before every commit.

## Review Focus

1. **`garrytan/gstack` root `SKILL.md` vs. top-level `<skill>/SKILL.md` folders and test fixtures:** A repo containing root `SKILL.md`, `browse/SKILL.md`, `test/fixtures/alpha/SKILL.md`, and `office-hours/SKILL.md` + `plan-ceo-review/SKILL.md` with `gstack`'s `includePaths` must skip root `SKILL.md`, skip `test/fixtures`, skip `browse`, and return only the portable Markdown skills, narrowing further when `selectedSkills` is provided (tested in Task 2 `tests/skills-manager.test.mjs`).
2. **Collision prefixing on `#subpack` sources (`vercel-labs/agent-skills#writing-guidelines`):** When `.agents/skills/writing-guidelines` already exists as an unmanaged user skill and `vercel-labs/agent-skills#writing-guidelines` is synced without `--adopt-skills`, `allocateSkillDirName` must strip `#` so the prefixed target directory satisfies `SAFE_SKILL_NAME_RE` instead of throwing an unsafe directory name error (tested in Task 2 `tests/skills-manager.test.mjs`).
3. **Shared-URL `#subpack` clone deduplication and independent pruning (`trailofbits/skills#appsec` + `trailofbits/skills#modern-python`):** Syncing two `#subpack` entries sharing one git URL clones the repository only once, records separate `installedDirs` on each pack, and removing `#modern-python` on a subsequent sync prunes `modern-python` while keeping `#appsec` skills intact (tested in Task 2 `tests/skills-manager.test.mjs`).
4. **React Native `package.json` depending on `"react"` must not trigger web `hasReact`:** A mobile repo with `"react"` and `"react-native"` (without `"react-dom"` or `"next"`) must set `stackSignals.hasReactNative: true` and `stackSignals.hasReact: false` so web-only `vercel-labs/agent-skills#react-web` is not auto-selected (tested in Task 3 `tests/inspect.test.mjs`).
5. **Postgres `signal:postgres-craft` suppression when either Postgres pack is already installed or answered `none`:** When `hasPostgres` is `true` and either `supabase/agent-skills#postgres-best-practices` or `microsoft/postgres-skills#postgresql-best-practices` is already in `skills.packs`, `evaluateRepoUpgrades` must not emit `signal:postgres-craft`; when neither is installed and the user answers `none`, `draftUpgradedConfig` records `'signal:postgres-craft'` in `evaluatedUpgrades` without adding a pack (tested in Task 4 `tests/upgrades.test.mjs`).

---

### Task 1: Sync `0.1.2` Baseline, Schema `selectedSkills`, Profiles, Stage Conflict Helper, and Filtered Stage Rendering

**Files:**
- Modify: `.agents/reporig.json:1-6`
- Modify: `skills/reporig/SKILL.md:228-235`
- Modify: `skills/reporig/scripts/catalog.mjs:1-145`
- Modify: `skills/reporig/scripts/schema.mjs:550-625`
- Modify: `skills/reporig/scripts/profiles.mjs:37-50`
- Modify: `skills/reporig/scripts/render-agents-md.mjs:373-405`
- Modify: `skills/reporig/scripts/render-references.mjs:58-70`
- Test: `tests/schema.test.mjs`, `tests/profiles.test.mjs`, `tests/render-agents-md.test.mjs`, `tests/render-references.test.mjs`

**Interfaces:**
- Consumes: `SPINE_STAGES`, `CURATED_SPINES` from `skills/reporig/scripts/catalog.mjs`
- Produces:
  1. `validateConfig(raw)` in `schema.mjs`: validates optional `pack.selectedSkills` (`undefined` omitted on normalized pack; when present, must be a non-empty array matching `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`, else pushes `'skills.packs[i].selectedSkills must be a non-empty array of lowercase kebab-case skill names.'`; deduplicated and sorted lexicographically).
  2. `stripPackRuntimeFields(pack)` in `profiles.mjs`: preserves `selectedSkills: [...pack.selectedSkills]` when `Array.isArray(pack.selectedSkills)`.
  3. Helpers exported from `skills/reporig/scripts/catalog.mjs`:
     1. `getSpineSelectableSkills(source) -> Array<{ name: string, stage: string }>`
     2. `computeSpineStageConflicts(packs) -> { conflictingStages: string[], autoAssignedStages: Record<string, string>, suggestedPrecedence: Record<string, string> | null }`
     3. `matchesCatalogCondition(condition, inspection) -> boolean`
  4. `formatSpineStageSummary(stage, owner, packs)` in `render-agents-md.mjs` and `renderSpinePrecedenceMd(cfg)` in `render-references.mjs`: filter `curatedOwner.stageSkills[stage]` by `winningPack.selectedSkills` when `Array.isArray(winningPack?.selectedSkills)`.

- [ ] **Step 1: Sync `0.1.2` version in `.agents/reporig.json` and `skills/reporig/SKILL.md` and write failing unit tests**

1. Update `"reporigVersion": "0.1.2"` in `.agents/reporig.json` and in the JSON reference example in `skills/reporig/SKILL.md` so baseline `skill-compliance.test.mjs` matches `REPORIG_VERSION`.
2. Add failing tests in `tests/schema.test.mjs`, `tests/profiles.test.mjs`, `tests/render-agents-md.test.mjs`, and `tests/render-references.test.mjs`:
   1. `validateConfig` accepts `selectedSkills: ['tdd', 'grill-me', 'tdd']` and normalizes to `['grill-me', 'tdd']`, omits `selectedSkills` when `undefined`, and rejects `selectedSkills: []`, `selectedSkills: 'grill-me'`, `selectedSkills: ['../bad']`, or `selectedSkills: ['UpperCase']` with `'skills.packs[0].selectedSkills must be a non-empty array of lowercase kebab-case skill names.'`.
   2. `computeSpineStageConflicts` with `obra/superpowers` (all skills) + `mattpocock/skills` (`selectedSkills: ['grill-me']`) returns `conflictingStages: ['discoverySpec']`, `autoAssignedStages: { taskBreakdown: 'obra/superpowers', implementation: 'obra/superpowers', codeReview: 'obra/superpowers' }`, and `suggestedPrecedence` assigning all 4 stages; returns `suggestedPrecedence: null` when `< 2` spines are selected; treats custom write-in spines as active on all 4 stages.
   3. `matchesCatalogCondition` evaluates `'always'`, `null`, `'hasFrontendUi'`, `'hasWebSurface'`, `'hasPlaywright'`, `'hasPlaywrightOrWeb'`, `'hasReact'`, `'hasPostgres'`, `'hasReactNative'`, `'hasSwift'`, `'hasPython'`, `'hasGo'`, and `'hasRust'`.
   4. `saveNamedProfile`, `matchSavedProfiles`, and `draftNamedProfile` preserve `selectedSkills` on packs and treat differing `selectedSkills` as non-matching profiles.
   5. `applyAgentsMd` and `renderReferenceFiles` (`spine-precedence.md`) display only `grill-me` (excluding unchecked `grill-with-docs` and `to-spec`) when `mattpocock/skills` owns `discoverySpec` with `selectedSkills: ['grill-me']`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/schema.test.mjs tests/profiles.test.mjs tests/render-agents-md.test.mjs tests/render-references.test.mjs`
Expected: FAIL (`computeSpineStageConflicts` and `matchesCatalogCondition` are not exported yet, and `selectedSkills` is stripped by `validateConfig`).

- [ ] **Step 3: Implement `selectedSkills`, catalog helpers, profile preservation, and filtered stage rendering**

1. In `skills/reporig/scripts/catalog.mjs`, implement and export `getSpineSelectableSkills(source)`, `computeSpineStageConflicts(packs)`, and `matchesCatalogCondition(condition, inspection)` per Spec Sections 1.1, 1.2, and 2.2.
2. In `skills/reporig/scripts/schema.mjs`, validate and normalize `pack.selectedSkills` using `SAFE_SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/` per Spec Section 2.1.
3. In `skills/reporig/scripts/profiles.mjs`, preserve `selectedSkills` inside `stripPackRuntimeFields(pack)`.
4. In `skills/reporig/scripts/render-agents-md.mjs` and `skills/reporig/scripts/render-references.mjs`, filter stage skill lists by `winningPack.selectedSkills` when present.

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (`0` failures across all test suites).

- [ ] **Step 5: Commit spec, plan, and Task 1**

```bash
git add docs/superpowers/specs/2026-11-16-comprehensive-spine-and-craft-skills-design.md docs/superpowers/plans/2026-11-16-comprehensive-spine-and-craft-skills.md .agents/reporig.json skills/reporig/SKILL.md skills/reporig/scripts/catalog.mjs skills/reporig/scripts/schema.mjs skills/reporig/scripts/profiles.mjs skills/reporig/scripts/render-agents-md.mjs skills/reporig/scripts/render-references.mjs tests/schema.test.mjs tests/profiles.test.mjs tests/render-agents-md.test.mjs tests/render-references.test.mjs
git commit -m "feat(schema): add selectedSkills filtering and spine stage conflict helpers (TJ-1962)"
```

---

### Task 2: Multi-Layout Skill Discovery, `selectedSkills` Syncing, `#subpack` Slugs, and URL-Deduplicated Cloning (`skills-manager.mjs`)

**Files:**
- Modify: `skills/reporig/scripts/skills-manager.mjs:15-30,451-665,946-1058,1203-1228,1375-1394,1729-1760,1912-1935,2070-2090`
- Test: `tests/skills-manager.test.mjs`

**Interfaces:**
- Consumes: `CURATED_SPINES`, `CURATED_SKILLS`, `SPINE_STAGES` from `skills/reporig/scripts/catalog.mjs`
- Produces:
  1. `discoverSkillsInClone(cloneDir, options)` supporting Priority 1 (`skills/**/SKILL.md`), Priority 2 (`plugins/**/skills/**/SKILL.md` and `plugin/**/skills/**/SKILL.md`), Priority 3 (root `SKILL.md` if `passesPathFilters('.', 'SKILL.md', ...)`, else 1-level `<cloneDir>/<dir>/SKILL.md`), and Priority 4 (`.agents/skills/**/SKILL.md` and `.claude/skills/**/SKILL.md`), skipping `test`, `tests`, `fixtures`, and `vendored`.
  2. `syncSkillPacks`, `updateInstalledPacks`, `checkPackUpdates`, and `previewBrownfieldSkillOps` supporting `pack.selectedSkills`, `#subpack` source slugs, and URL-deduplicated `cloneRepoShallow` / `queryRemoteHeadSha` calls.

- [ ] **Step 1: Write failing tests in `tests/skills-manager.test.mjs`**

1. Add tests covering:
   1. `discoverSkillsInClone` discovers `plugins/<p>/skills/<s>/SKILL.md` and `plugin/skills/<s>/SKILL.md` while skipping `plugins/code-improver/tests/fixtures/**` and `plugins/vendored/**`.
   2. `discoverSkillsInClone` discovers 1-level `<cloneDir>/playwright-best-practices/SKILL.md` when root `SKILL.md` is absent, and on a `gstack`-shaped repo (containing root `SKILL.md`, `browse/SKILL.md`, `test/fixtures/alpha/SKILL.md`, `office-hours/SKILL.md`, and `plan-ceo-review/SKILL.md`) with `includePaths: ['office-hours/**', 'plan-ceo-review/**']` skips root `SKILL.md`, `browse`, and `test/fixtures` to return `['office-hours', 'plan-ceo-review']`.
   3. `syncSkillPacks` and `updateInstalledPacks` honor `pack.selectedSkills` (after applying `includePaths` / `excludePaths` and before `filterPackSkillsForMultiSpine`) and persist `selectedSkills` on returned pack objects.
   4. Collision prefixing when `.agents/skills/writing-guidelines` already exists as an unmanaged folder and `vercel-labs/agent-skills#writing-guidelines` is synced without `--adopt-skills` produces a valid `SAFE_SKILL_NAME_RE` directory name (`writing-guidelines-vercel-labs-agent-skills` or `agent-skills-writing-guidelines`, zero `#` characters).
   5. URL deduplication: configuring two `#subpack` entries sharing the same local git fixture URL (`trailofbits/skills#appsec` and `trailofbits/skills#modern-python`) clones the git repo once (verified by counting git `upload-pack` invocations or replacing remote URL after checking single-clone behavior / inspecting distinct `installedDirs` with identical `commitSha`), queries `ls-remote` once in `checkPackUpdates`, and removing `#modern-python` on a subsequent `syncSkillPacks` prunes `modern-python` while keeping `#appsec`'s installed skills intact.

- [ ] **Step 2: Run `tests/skills-manager.test.mjs` to verify new tests fail**

Run: `node --test tests/skills-manager.test.mjs`
Expected: FAIL (`plugins/` and 1-level `<dir>/SKILL.md` are not discovered, `selectedSkills` is ignored, and `#` breaks slug candidates).

- [ ] **Step 3: Implement multi-layout discovery, `selectedSkills`, `#subpack` slug sanitization, and URL clone/SHA caching in `skills/reporig/scripts/skills-manager.mjs`**

1. Add `'test'`, `'fixtures'`, and `'vendored'` to `SKIPPED_DISCOVERY_DIRS`.
2. Extend `discoverSkillsInClone` with Priority 2 (`plugins/` and `plugin/` roots via `walkSkillSearchRoot`) and Priority 3 fallback scanning direct 1-level subdirectories `<cloneDir>/<dir>/SKILL.md` (skipping `.` dirs, `SKIPPED_DISCOVERY_DIRS`, `skills`, `plugins`, `plugin`, and `template`, checking `SAFE_SKILL_NAME_RE` and `passesPathFilters(dirName, `${dirName}/SKILL.md`, includeMatchers, excludeMatchers)`).
3. Update `extractFallbackNameFromPack` and `derivePackSlugCandidates` to split `source` on `#` (`[baseSource, subpackSlug]`), deriving clean `SAFE_SKILL_NAME_RE` slugs from `baseSource` and optional `subpackSlug`.
4. Filter by `pack.selectedSkills` in `discoverAndFilterPackSkills` and `collectKnownCatalogSkillsForPacks` (using `CURATED_SKILLS[source].skillNames` when available), and preserve `...(Array.isArray(pack.selectedSkills) ? { selectedSkills: [...pack.selectedSkills] } : {})` on `syncSkillPacks` and `updateInstalledPacks` outputs.
5. Cache shallow clones by `pack.url.trim()` in `syncSkillPacks` and `updateInstalledPacks` (`cloneCacheByUrl` mapping URL -> `{ cloneDir, commitSha }`) and cache `queryRemoteHeadSha` results/errors by `pack.url.trim()` in `checkPackUpdates`.

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (`0` failures across all test suites).

- [ ] **Step 5: Commit Task 2**

```bash
git add skills/reporig/scripts/skills-manager.mjs tests/skills-manager.test.mjs
git commit -m "feat(skills): support plugin/root-child layouts, selectedSkills, and URL clone dedup (TJ-1962)"
```

---

### Task 3: Stack Signal Detection (`stackSignals`) and Brownfield `#subpack` Attribution (`inspect.mjs`)

**Files:**
- Modify: `skills/reporig/scripts/inspect.mjs:417-498,874-887,1195-1305,1525-1595`
- Test: `tests/inspect.test.mjs`

**Interfaces:**
- Consumes: `CURATED_SKILLS`, `CURATED_SPINES` from `skills/reporig/scripts/catalog.mjs`
- Produces:
  1. `inspectRepo(cwd)` returning `stackSignals: { hasReact: boolean, hasReactNative: boolean, hasPostgres: boolean, hasSwift: boolean }` alongside all existing top-level keys.
  2. Brownfield skill attribution matching multi-skill `CURATED_SKILLS[source].skillNames` (when `skillNames` is present, falling back to repo slug) and resolving `skills-lock.json` base `<owner>/<repo>` entries to specific `#subpack` keys via `entry.name`.

- [ ] **Step 1: Write failing tests in `tests/inspect.test.mjs`**

1. Update `EXPECTED_TOP_KEYS` in `tests/inspect.test.mjs` to include `'stackSignals'` and assert `result.stackSignals` on existing fixtures (`Fixture 1` -> `{ hasReact: true, hasReactNative: false, hasPostgres: false, hasSwift: false }`; `Fixture 2` -> all `false`).
2. Add tests covering:
   1. React Native `package.json` (`dependencies: { react: '^19.0.0', 'react-native': '0.78.0', expo: '~53.0.0' }`) sets `hasReactNative: true` and `hasReact: false`, whereas adding `'react-dom'` or `'next'` sets both `hasReactNative: true` and `hasReact: true`.
   2. `hasPostgres` detects JS (`pg`, `drizzle-orm`, `@supabase/supabase-js`), Python (`psycopg`, `asyncpg` in `pyproject.toml` or `requirements.txt`), Rust (`sqlx` in `Cargo.toml`), Go (`jackc/pgx` in `go.mod`), `prisma/schema.prisma` (`provider = "postgresql"` vs `provider = "sqlite"` which stays `false`), `supabase/config.toml`, and `docker-compose.yml` `postgres:` image.
   3. `hasSwift` detects `Package.swift`, `.swift` source files, and `.xcodeproj` / `.xcworkspace` directories.
   4. Brownfield `skills-lock.json` with `{ skills: { "writing-guidelines": { source: "vercel-labs/agent-skills", sourceType: "github" } } }` resolves to `#subpack` when present in `CURATED_SKILLS`, and `CURATED_SKILL_BY_NAME` attributes unambiguous `skillNames` entries cleanly.

- [ ] **Step 2: Run `tests/inspect.test.mjs` to verify new tests fail**

Run: `node --test tests/inspect.test.mjs`
Expected: FAIL (`result.stackSignals` is missing).

- [ ] **Step 3: Implement `detectStackSignals` and `skillNames` / `#subpack` brownfield attribution in `skills/reporig/scripts/inspect.mjs`**

1. Implement `detectStackSignals({ rootDir, signals, jsDeps, pyprojectText, cargoText, goModText })` per Spec Section 3.1 (checking `provider\s*=\s*["']postgresql["']` on `prisma/schema.prisma` so SQLite/MySQL Prisma schemas do not false-trigger `hasPostgres`).
2. Update `CURATED_SKILL_BY_SLUG` / `CURATED_SKILL_BY_NAME` and `resolvePackMetaFromLock` per Spec Section 3.2 so both legacy 2-entry `CURATED_SKILLS` and Task 4's expanded 18-entry `CURATED_SKILLS` (`skillNames` + `#subpack` keys) attribute skills deterministically.
3. Include `stackSignals` on the object returned by `inspectRepo(cwd)`.

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (`0` failures across all test suites).

- [ ] **Step 5: Commit Task 3**

```bash
git add skills/reporig/scripts/inspect.mjs tests/inspect.test.mjs
git commit -m "feat(inspect): detect stackSignals and attribute subpack brownfield skills (TJ-1962)"
```

---

### Task 4: Expanded 5-Spine + 18-Pack Catalog, Preset Defaults, Update Mode Postgres Questionnaire, `SKILL.md`, Dogfooding, and `README.md`

**Files:**
- Modify: `skills/reporig/scripts/catalog.mjs:19-145`
- Modify: `skills/reporig/scripts/cli.mjs:215-250`
- Modify: `skills/reporig/scripts/upgrades.mjs:438-475,592-642,665-760`
- Modify: `skills/reporig/SKILL.md:70-95,224-295`
- Modify: `README.md:60-68`
- Modify: `.agents/reporig.json`
- Test: `tests/schema.test.mjs`, `tests/upgrades.test.mjs`, `tests/cli-e2e.test.mjs`, `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: `matchesCatalogCondition` from `catalog.mjs`, `stackSignals` from `inspect.mjs`, `selectedSkills` from `schema.mjs` / `skills-manager.mjs`
- Produces:
  1. Expanded `CURATED_SPINES` (5 spines) and `CURATED_SKILLS` (18 Tier 1 and Tier 2 packs) in `catalog.mjs` matching Spec Sections 1.1 and 1.2 verbatim.
  2. `handlePreset` in `cli.mjs` emitting `obra/superpowers` plus every `CURATED_SKILLS` entry matching `matchesCatalogCondition(skill.defaultWhen, inspection)`.
  3. `detectLiveSignals`, `collectBaselineEvaluatedIds`, `evaluateRepoUpgrades`, and `draftUpgradedConfig` in `upgrades.mjs` handling `matchesCatalogCondition` for `choiceGroup === null` packs plus the 3-option `signal:postgres-craft` questionnaire (`supabase-postgres`, `microsoft-postgres`, `none`) when `hasPostgres` is `true`.
  4. Updated `skills/reporig/SKILL.md`, `README.md`, and dogfooded `.agents/reporig.json` passing all compliance and hygiene assertions.

- [ ] **Step 1: Update and add failing tests in `tests/schema.test.mjs`, `tests/upgrades.test.mjs`, `tests/cli-e2e.test.mjs`, and `tests/skill-compliance.test.mjs`**

1. In `tests/schema.test.mjs`: assert all 5 `CURATED_SPINES` keys (including `garrytan/gstack` `callout` and `mattpocock/skills` updated `includePaths`) and all 18 `CURATED_SKILLS` keys (`tier`, `suggestWhen`, `defaultWhen`, `choiceGroup`, `includePaths`, `excludePaths`, `skillNames`), verifying zero `deploy-to-vercel`, `vercel-cli-with-tokens`, `vercel-optimize`, `docx`, `pdf`, `pptx`, `xlsx`, or `golang-samber-*` inclusions.
2. In `tests/upgrades.test.mjs`:
   1. Test `signal:curated-skill:<source>` firing via `matchesCatalogCondition` for newly matched stack signals (`hasReact`, `languages: ['go']`, `'always'` packs on un-watermarked configs) and suppression via `collectBaselineEvaluatedIds`.
   2. Test `signal:postgres-craft` appearing in `questionnaireItems` when `stackSignals.hasPostgres: true` and neither Postgres pack is installed; verify answering `supabase-postgres` adds `supabase/agent-skills#postgres-best-practices`, answering `microsoft-postgres` adds `microsoft/postgres-skills#postgresql-best-practices`, answering `none` adds `'signal:postgres-craft'` to `evaluatedUpgrades` without adding a pack, and having either Postgres pack already in `skills.packs` suppresses `signal:postgres-craft`.
3. In `tests/cli-e2e.test.mjs`: update `preset` starter pack assertions on the Vite + TS + React + Playwright fixture and non-JS backend fixture to verify the rich signal-matched default pack list, plus test `cli.mjs draft-upgrades --answer signal:postgres-craft=microsoft-postgres`.
4. In `tests/skill-compliance.test.mjs`: add `docs/superpowers/specs/2026-11-16-comprehensive-spine-and-craft-skills-design.md` and `docs/superpowers/plans/2026-11-16-comprehensive-spine-and-craft-skills.md` to `checkedFiles` in the prose/secret hygiene test, and assert `SKILL.md` documents `selectedSkills` and `garrytan/gstack`'s Markdown-only scope.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/schema.test.mjs tests/upgrades.test.mjs tests/skill-compliance.test.mjs`
Expected: FAIL (`CURATED_SPINES` still has 3 keys, `CURATED_SKILLS` still has 2 keys, and `signal:postgres-craft` is not implemented yet).

- [ ] **Step 3: Implement catalog entries, `cli.mjs preset`, `upgrades.mjs` detectors, `SKILL.md`, `README.md`, and dogfooded `.agents/reporig.json`**

1. Populate all 5 `CURATED_SPINES` and 18 `CURATED_SKILLS` entries in `skills/reporig/scripts/catalog.mjs` per Spec Sections 1.1 and 1.2 (including all 39 standard `golang-*` skill slugs on `samber/cc-skills-golang`).
2. Replace hardcoded `hasFrontendUi` / `hasWebSurface` checks in `handlePreset` (`skills/reporig/scripts/cli.mjs`) with iterating `Object.values(CURATED_SKILLS)` where `matchesCatalogCondition(skill.defaultWhen, inspection)` is `true`.
3. Update `skills/reporig/scripts/upgrades.mjs` so `detectLiveSignals` and `collectBaselineEvaluatedIds` evaluate `matchesCatalogCondition(skill.defaultWhen, safeInspection)` for `skill.choiceGroup === null` entries, and integrate `signal:postgres-craft` into `evaluateRepoUpgrades`, `draftUpgradedConfig`, and `collectBaselineEvaluatedIds` per Spec Section 5.2 (suppressing `signal:postgres-craft` whenever either Postgres `#subpack` is already in `config.skills.packs` or `'signal:postgres-craft'` is in `alreadyEvaluated`).
4. Update `skills/reporig/SKILL.md` Stage 1 and reference snippets, update `README.md` Stage 1 summary, and add the `'always'` baseline signal IDs (`signal:curated-skill:blader/humanizer`, `signal:curated-skill:cloudflare/security-audit-skill`, `signal:curated-skill:trailofbits/skills#appsec`, `signal:curated-skill:vercel-labs/agent-skills#writing-guidelines`) to `.agents/reporig.json` `evaluatedUpgrades` so `timothyjordan/reporig` remains drift-free (`hasRecommendations: false`).

- [ ] **Step 4: Run full test suite and tarball check to verify green output**

Run: `npm test`
Expected: PASS (`0` failures across all unit, integration, tarball, E2E, and compliance suites).

- [ ] **Step 5: Commit Task 4**

```bash
git add skills/reporig/scripts/catalog.mjs skills/reporig/scripts/cli.mjs skills/reporig/scripts/upgrades.mjs skills/reporig/SKILL.md README.md .agents/reporig.json tests/schema.test.mjs tests/upgrades.test.mjs tests/cli-e2e.test.mjs tests/skill-compliance.test.mjs
git commit -m "feat(catalog): expand spine and two-tier neutral craft skills with rich defaults (TJ-1962)"
```
