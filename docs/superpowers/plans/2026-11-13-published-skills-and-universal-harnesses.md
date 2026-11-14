# Published-Only Pack Discovery and Universal Harness Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix upstream pack skill discovery so only published skills install (`TJ-1967`), preserve per-pack `includePaths`/`excludePaths`, configure every rigged repository universally across `.agents/skills` and `.claude/skills` plus `CLAUDE.md` without asking about coding agents, and gate the bundled Linear CLI fallback on a Linear-only yes/no prompt.

**Architecture:** Reorder `discoverSkillsInClone` (`skills/**` -> root `SKILL.md` -> non-workspace `.agents/skills` or `.claude/skills` narrowed to published repo slug), wire `CURATED_SKILLS` filters into `discoverAndFilterPackSkills`, and preserve optional `includePaths`/`excludePaths` across validation and sync. Make `harnesses` optional (`[]` by default), always write the `CLAUDE.md` (`@AGENTS.md`) bridge, maintain `.claude/skills -> ../.agents/skills` (with per-skill and copy fallbacks) in Node `fs`, and replace the `antigravity` harness check for Linear CLI fallback with `providers.issues.includeCliFallback` (`linear-cli-shim.md`).

**Tech Stack:** Node.js 20+ native ESM (`node:fs`, `node:path`, `node:test`, `node:assert/strict`), `git` CLI, zero external npm dependencies.

**Spec:** `docs/superpowers/specs/2026-11-13-published-skills-and-universal-harnesses-design.md`

## Global Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM and `git` CLI only (never shell out to `npx skills`).
- Protected path `skills/reporig/scripts/templates/` must remain untouched.
- Managed `AGENTS.md` output must stay deterministic and within `<= 110` managed lines across maximal configurations.
- Backward compatibility: existing `.agents/reporig.json` files with `harnesses` / `customHarnesses` (including Linear + `antigravity` configs written before `includeCliFallback` existed) must remain valid and preserve active Linear CLI fallback behavior on upgrade.
- Zero em dashes (`\u2014`) and zero spaced-hyphen sentence punctuation (`\x20--?\x20`) in all source files, markdown docs, specs, plans, tests, and generated output.
- Pre-commit gate: `npm test` must pass with zero failures before every commit.

## Review Focus

1. **Author-internal helper skills inside a distribution-folder pack (such as `pbakaus/impeccable` keeping personal skills in `.claude/skills/`):** Priority 3 fallback and `CURATED_SKILLS['pbakaus/impeccable'].includePaths` must install only `impeccable` and ignore any extra author-local skills in `.claude/skills/` or `.agents/skills/` (tested in Task 1 `tests/skills-manager.test.mjs`).
2. **Omitted `includePaths` / `excludePaths` normalized to `[]` clobbering catalog defaults:** `validateConfig` must omit `includePaths` and `excludePaths` when `undefined` so `pack.includePaths ?? curatedEntry?.includePaths ?? []` continues applying `mattpocock/skills` (`['skills/engineering/**']`) and `pbakaus/impeccable` catalog filters after validation (tested in Task 1 `tests/schema.test.mjs` and `tests/skills-manager.test.mjs`).
3. **Root-`SKILL.md` repository containing its own `.claude/skills` symlink or `skills-lock.json`:** Vendoring a root-`SKILL.md` repo must exclude `.claude`, `.worktrees`, and `skills-lock.json` so upstream workspace links or lockfiles are never copied into `<target>/.agents/skills/<skill>/` (tested in Task 1 `tests/skills-manager.test.mjs`).
4. **Dangling `.claude/skills` symlink or clobbered user `.claude/skills/` directory:** `apply --skip-skills` on a repo without `.agents/skills` must not create a broken `.claude/skills` symlink, and `apply` on a repo with a pre-existing real `.claude/skills/` directory containing custom user skills must link/mirror managed skills per-directory without deleting user skills (tested in Task 2 `tests/skills-manager.test.mjs` and `tests/cli-e2e.test.mjs`).
5. **Upgrading an existing Linear + Antigravity config written before `includeCliFallback` existed:** Validating and applying an older config with `providers.issues.id === 'linear'`, `harnesses: ['claude-code', 'antigravity']`, and omitted `includeCliFallback` must default `includeCliFallback` to `true`, write `.agents/references/linear-cli-shim.md`, and prune legacy `.agents/references/linear-antigravity-shim.md` (tested in Task 2 `tests/schema.test.mjs` and `tests/render-references.test.mjs`).

---

### Task 1: Published-Only Pack Discovery, `impeccable` Filter, Root Copy Exclusions, and `includePaths`/`excludePaths` Persistence

**Files:**
- Modify: `skills/reporig/scripts/catalog.mjs:114-134`
- Modify: `skills/reporig/scripts/schema.mjs:510-548`
- Modify: `skills/reporig/scripts/skills-manager.mjs:6-36,331-412,798-816,918-926,1359-1367`
- Modify: `skills/reporig/scripts/cli.mjs:571-579`
- Test: `tests/schema.test.mjs`, `tests/skills-manager.test.mjs`

**Interfaces:**
- Consumes: `CURATED_SPINES`, `CURATED_SKILLS` from `skills/reporig/scripts/catalog.mjs`
- Produces:
  1. `CURATED_SKILLS['pbakaus/impeccable'].includePaths`: `['.agents/skills/impeccable/**', '.claude/skills/impeccable/**', 'skills/impeccable/**', 'SKILL.md']`, `excludePaths: []` (and `includePaths: []`, `excludePaths: []` on `CURATED_SKILLS['timothyjordan/a14y']`).
  2. `validateConfig(raw)` in `schema.mjs`: validates optional `skills.packs[i].includePaths` and `skills.packs[i].excludePaths` as arrays of non-empty strings, preserving trimmed arrays when defined and omitting keys when `undefined`.
  3. `discoverSkillsInClone(cloneDir, options)` in `skills-manager.mjs`: Priority 1 `skills/**/SKILL.md` -> Priority 2 root `SKILL.md` -> Priority 3 `.agents/skills/**/SKILL.md` then `.claude/skills/**/SKILL.md` (skipped when `.agents/reporig.json` or `skills-lock.json` exists unless `options.includePaths` explicitly targets `.agents` or `.claude`; when no explicit hidden `includePaths` is set and `options.fallbackName` matches a discovered skill name, returns only matching skill entries).
  4. `ROOT_SKILL_COPY_EXCLUDES` in `skills-manager.mjs`: `new Set(['.git', 'node_modules', 'tests', 'test', '.superpowers', '.agents', '.claude', '.worktrees', 'skills-lock.json'])`.
  5. `syncSkillPacks`, `updateInstalledPacks`, and `cli.mjs` `dryRun` `plannedPacks` preserving `includePaths` and `excludePaths` when present on a pack.

- [ ] **Step 1: Write failing tests in `tests/schema.test.mjs` and `tests/skills-manager.test.mjs`**

1. In `tests/schema.test.mjs`, add tests asserting:
   1. `CURATED_SKILLS['pbakaus/impeccable'].includePaths` equals `['.agents/skills/impeccable/**', '.claude/skills/impeccable/**', 'skills/impeccable/**', 'SKILL.md']`.
   2. `validateConfig` accepts `skills.packs[0].includePaths: ['SKILL.md']` and `excludePaths: ['.agents/**']` and preserves them on `result.value.skills.packs[0]`, omits `includePaths`/`excludePaths` keys when `undefined` on input, and rejects empty strings or non-arrays (`skills.packs[0].includePaths must be an array of non-empty strings.`).
2. In `tests/skills-manager.test.mjs`, update the legacy `.agents/skills` priority test and add tests asserting:
   1. `testbotpro` reproduction (`TJ-1967`): a pack repo with root `SKILL.md` (`name: testbotpro`), `scripts/run.mjs`, `.agents/reporig.json`, `.agents/skills/{impeccable,a14y,reporig,brainstorming}/SKILL.md`, `.claude/skills` symlink -> `../.agents/skills`, and `skills-lock.json`, synced alongside `pbakaus/impeccable` (`.claude/skills/impeccable/SKILL.md` plus extra author-internal `.claude/skills/paul-internal/SKILL.md`, no `reporig.json`) and `timothyjordan/a14y` (`skills/a14y/SKILL.md`), installs `testbotpro` (with `scripts/run.mjs` and without `.agents`, `.claude`, or `skills-lock.json` inside `.agents/skills/testbotpro/`), `impeccable` (unprefixed, from `pbakaus/impeccable`, with `paul-internal` NOT installed), and `a14y` (unprefixed, from `timothyjordan/a14y`).
   2. Non-skill app repo with `.agents/reporig.json` or `skills-lock.json` and vendored `.agents/skills/brainstorming/SKILL.md` (no `skills/` or root `SKILL.md`) returns `[]` from `discoverSkillsInClone`, unless `includePaths: ['.agents/skills/brainstorming/**']` is explicitly passed.
   3. Uncurated distribution-folder repo (`acme/widget-polish` with `.claude/skills/widget-polish/SKILL.md` and `.claude/skills/author-scratch/SKILL.md`, no `reporig.json`) narrows to `['widget-polish']` via `fallbackName: 'widget-polish'`.
   4. `syncSkillPacks` and `updateInstalledPacks` preserve `includePaths` and `excludePaths` on returned `packs[]` when set, while packs with omitted `includePaths` still apply `CURATED_SPINES['mattpocock/skills'].includePaths` (`['skills/engineering/**']`) after `validateConfig`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/schema.test.mjs tests/skills-manager.test.mjs`
Expected: FAIL (`discoverSkillsInClone` still checks `.agents/skills` before root `SKILL.md`, `CURATED_SKILLS['pbakaus/impeccable'].includePaths` is `undefined`, and `validateConfig` / `syncSkillPacks` strip `includePaths` and `excludePaths`).

- [ ] **Step 3: Implement published-only discovery, catalog filters, root exclusions, and `includePaths`/`excludePaths` persistence**

1. `skills/reporig/scripts/catalog.mjs`: Add `includePaths: ['.agents/skills/impeccable/**', '.claude/skills/impeccable/**', 'skills/impeccable/**', 'SKILL.md']`, `excludePaths: []` to `CURATED_SKILLS['pbakaus/impeccable']`, and `includePaths: []`, `excludePaths: []` to `CURATED_SKILLS['timothyjordan/a14y']`.
2. `skills/reporig/scripts/schema.mjs`: In `validateConfig` `raw.skills.packs.forEach`, validate `pack.includePaths` and `pack.excludePaths` when `!== undefined` (`Array.isArray(val) && val.every(isNonEmptyString)`), pushing `skills.packs[${index}].includePaths must be an array of non-empty strings.` (or `excludePaths`) on failure, and conditionally attach `...(Array.isArray(pack.includePaths) ? { includePaths: pack.includePaths.map((p) => p.trim()) } : {})` (and same for `excludePaths`) on normalized pack entries.
3. `skills/reporig/scripts/skills-manager.mjs`:
   1. Import `CURATED_SKILLS` alongside `CURATED_SPINES` from `./catalog.mjs`.
   2. Add `'.claude'`, `'.worktrees'`, and `'skills-lock.json'` to `ROOT_SKILL_COPY_EXCLUDES`.
   3. In `discoverSkillsInClone(cloneDir, options)`: check Priority 1 (`skills/**/SKILL.md`), then Priority 2 (root `SKILL.md`), then Priority 3 (`['.agents', '.claude']`): compute `hasWorkspaceManifest = isFile(path.join(resolvedCloneDir, '.agents', 'reporig.json')) || isFile(path.join(resolvedCloneDir, 'skills-lock.json'))` and `explicitHiddenInclude = Array.isArray(options.includePaths) && options.includePaths.some((p) => /(?:^|\/)\.(?:agents|claude)(?:\/|$)/.test(toPosixPath(String(p))))`; if `hasWorkspaceManifest && !explicitHiddenInclude` return `[]`; otherwise walk `.agents/skills` then `.claude/skills`, and when `discoveredAlt.length > 0 && !explicitHiddenInclude`, sanitize `options.fallbackName` and if `SAFE_SKILL_NAME_RE.test(expectedSlug)` and `discoveredAlt.some((s) => s.name === expectedSlug)`, return `discoveredAlt.filter((s) => s.name === expectedSlug)`.
   4. In `discoverAndFilterPackSkills`, set `const curatedEntry = CURATED_SPINES[pack.source] ?? CURATED_SKILLS[pack.source];` and read `curatedEntry?.includePaths` / `curatedEntry?.excludePaths`.
   5. In `syncSkillPacks` (`updatedPacks.push`) and `updateInstalledPacks` (`resultPacks.push`), conditionally spread `includePaths: [...pack.includePaths]` and `excludePaths: [...pack.excludePaths]` when `Array.isArray(...)`.
4. `skills/reporig/scripts/cli.mjs`: In `handleApply` `dryRun` `plannedPacks`, conditionally spread `includePaths` and `excludePaths` when `Array.isArray(...)`.

- [ ] **Step 4: Run test suite to verify green output**

Run: `npm test`
Expected: PASS (all suites green, `0` failures).

- [ ] **Step 5: Commit Task 1**

```bash
git add skills/reporig/scripts/catalog.mjs skills/reporig/scripts/schema.mjs skills/reporig/scripts/skills-manager.mjs skills/reporig/scripts/cli.mjs tests/schema.test.mjs tests/skills-manager.test.mjs
git commit -m "fix(skills): vendor only published pack skills and preserve path filters (TJ-1967)"
```

---

### Task 2: Universal Harness Layout, `.claude/skills` Bridge, `includeCliFallback`, `linear-cli-shim.md`, and Dogfood Re-Sync

**Files:**
- Modify: `skills/reporig/scripts/schema.mjs:88-103,180-190,281-326,460-468`
- Modify: `skills/reporig/scripts/skills-manager.mjs:818-940,942-985,1145-1377`
- Modify: `skills/reporig/scripts/render-agents-md.mjs:385-468,490-514,764-801`
- Modify: `skills/reporig/scripts/render-references.mjs:13-22,110-176`
- Modify: `skills/reporig/scripts/cli.mjs:19-36,234-250,317-349,407-500,533-548,589-654`
- Modify: `.agents/reporig.json`, `AGENTS.md`, `.agents/references/linear-cli-shim.md` (and prune `.agents/references/linear-antigravity-shim.md`)
- Test: `tests/schema.test.mjs`, `tests/skills-manager.test.mjs`, `tests/render-agents-md.test.mjs`, `tests/render-references.test.mjs`, `tests/cli-e2e.test.mjs`, `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: Task 1 `validateConfig` and `skills-manager.mjs` pack sync
- Produces:
  1. `buildConfigFromPreset(presetId, overrides)` and `validateConfig(raw)` in `schema.mjs`: `harnesses` and `customHarnesses` optional (`[]` default when omitted; legacy non-empty values still validated); `providers.issues.includeCliFallback` boolean (`false` in `buildConfigFromPreset`; in `validateConfig`, when `undefined`, defaults to `true` if `slotVal.id === 'linear' && Array.isArray(raw.harnesses) && raw.harnesses.includes('antigravity')`, else `false`).
  2. `syncClaudeSkillsBridge({ cwd, managedDirs, removedDirs = [], symlinkImpl = fs.symlinkSync }) -> { mode: 'none' | 'symlink' | 'copy' | 'per-skill' | 'custom-preserved' }` exported from `skills-manager.mjs`, called at the end of `syncSkillPacks`, `updateInstalledPacks`, and `cli.mjs apply --skip-skills`.
  3. `computeReferenceFlags(config)` in `render-agents-md.mjs` returning `{ hasMultipleSpines, hasImpeccable, hasA14y, hasPlaywright, hasLinearCliFallback }`, `applyClaudeMd({ existingContent = null, includeClaudeBridge = true })`, and `buildToolingSection` omitting `- **Harnesses:**`, noting `(linked at .claude/skills/)`, and rendering `- **Linear CLI fallback:**` pointing to `.agents/references/linear-cli-shim.md`.
  4. `MANAGED_REFERENCE_FILES = ['spine-precedence.md', 'playwright-e2e.md', 'linear-cli-shim.md', 'linear-cli.mjs']` and `LEGACY_MANAGED_REFERENCE_FILES = ['testbotpro-workflow.md', 'linear-antigravity-shim.md']` in `render-references.mjs`.

- [ ] **Step 1: Write failing tests across engine suites**

1. `tests/schema.test.mjs`:
   1. `buildConfigFromPreset` produces `harnesses: []`, `customHarnesses: []`, and `providers.issues.includeCliFallback: false`.
   2. `validateConfig` accepts omitted or empty `harnesses: []` and `customHarnesses: []`, still rejects unknown harness names when provided, validates `providers.issues.includeCliFallback` must be boolean when provided, and defaults omitted `includeCliFallback` to `true` when `issues.id === 'linear'` and `harnesses` includes `'antigravity'` (else `false`).
2. `tests/skills-manager.test.mjs`:
   1. `syncSkillPacks` creates relative symlink `<repo>/.claude/skills -> ../.agents/skills` (`fs.readlinkSync` equals `'../.agents/skills'`), and `updateInstalledPacks` maintains it.
   2. `syncClaudeSkillsBridge` returns `{ mode: 'none' }` and creates no `.claude/skills` entry when `.agents/skills` does not exist (and cleans up a stale `../.agents/skills` symlink if `.agents/skills` was removed).
   3. When `<repo>/.claude/skills/` already exists as a real directory containing an unmanaged `my-claude-skill/SKILL.md`, `syncSkillPacks` preserves `my-claude-skill` and creates per-skill relative links (`../../.agents/skills/<dirName>`) inside `.claude/skills/`, pruning removed managed links on deselection (`{ mode: 'per-skill' }`).
   4. When `symlinkImpl` throws `Object.assign(new Error('denied'), { code: 'EPERM' })`, `syncClaudeSkillsBridge` falls back to copying skill directories (`{ mode: 'copy' }`).
   5. `checkPackUpdates` returns a single universal `harnessNotes` entry mentioning `.agents/skills/` and `.claude/skills/` when `harnesses` is `[]`.
3. `tests/render-agents-md.test.mjs` and `tests/render-references.test.mjs`:
   1. Expect `computeReferenceFlags` key `hasLinearCliFallback` (driven by `issues.id === 'linear' && issues.includeCliFallback === true`, plus legacy upgrade compatibility), `MANAGED_REFERENCE_FILES` containing `'linear-cli-shim.md'`, `LEGACY_MANAGED_REFERENCE_FILES` containing `'linear-antigravity-shim.md'`, `AGENTS.md` omitting `- **Harnesses:**`, mentioning `(linked at \`.claude/skills/\`)`, rendering `- **Linear CLI fallback:**` with `.agents/references/linear-cli-shim.md`, and `syncReferences` pruning legacy `.agents/references/linear-antigravity-shim.md`.
4. `tests/cli-e2e.test.mjs`:
   1. Assert `preset` emits `harnesses: []` and `providers.issues.includeCliFallback: false` (including on `markerRepo`).
   2. In Test 1, set `draft.providers.issues = { id: 'linear', projectHint: 'Portal Core', includeCliFallback: true, customName: null, notes: null }`, assert `AGENTS.md` and `.agents/references/linear-cli-shim.md` are written, and assert `<targetRepo>/.claude/skills` is a relative symlink `'../.agents/skills'` resolving vendored skills across `apply`, `update-skills`, and deselection.
   3. In Test 2 (`apply --skip-skills` on `pyRepo`), assert `CLAUDE.md` IS written (`'@AGENTS.md\n'`) while neither `.agents/skills` nor `.claude/skills` (`fs.lstatSync` throws `ENOENT`) is created.
   4. In the rollback test, assert fresh setup failure leaves no `.claude` directory behind, and update failure restores pre-existing `CLAUDE.md`, `.claude/skills`, and does not leave `linear-cli-shim.md` behind.

- [ ] **Step 2: Run engine tests to verify they fail**

Run: `node --test tests/schema.test.mjs tests/skills-manager.test.mjs tests/render-agents-md.test.mjs tests/render-references.test.mjs tests/cli-e2e.test.mjs`
Expected: FAIL (`validateConfig` rejects empty `harnesses: []`, `syncClaudeSkillsBridge` does not exist, `linear-antigravity-shim.md` is still rendered, and `cli.mjs` still infers harnesses and skips `CLAUDE.md` when `'claude-code'` is absent).

- [ ] **Step 3: Implement universal schema, `.claude/skills` bridge, always-on `CLAUDE.md`, `linear-cli-shim.md`, rollback snapshot, and dogfood re-sync**

1. `skills/reporig/scripts/schema.mjs`:
   1. In `buildConfigFromPreset`: default `harnesses` to `hasExplicitHarnesses ? structuredClone(overrides.harnesses) : []`, and add `includeCliFallback: false` to default `providers.issues` before spreading `providerOverrides.issues`.
   2. In `validateConfig`: remove the `if (normalizedHarnesses.length === 0 && normalizedCustomHarnesses.length === 0)` error check; in `slot === 'issues'`, validate `slotVal.includeCliFallback` is boolean when `!== undefined`, and set `normalizedSlot.includeCliFallback = typeof slotVal.includeCliFallback === 'boolean' ? slotVal.includeCliFallback : (slotVal.id === 'linear' && normalizedHarnesses.includes('antigravity'))`.
2. `skills/reporig/scripts/skills-manager.mjs`:
   1. Export `syncClaudeSkillsBridge({ cwd, managedDirs = [], removedDirs = [], symlinkImpl = fs.symlinkSync } = {})` implementing the 4 cases from Spec Section 3 (no dangling link when `.agents/skills` absent; relative symlink `../.agents/skills` with copy fallback on `EPERM`/`EACCES`/`ENOSYS`; custom symlink preserved; per-skill `../../.agents/skills/<dir>` links or `.reporig-mirror` copies inside pre-existing real `.claude/skills/` directory without touching unmanaged user entries).
   2. Call `syncClaudeSkillsBridge` at the end of `syncSkillPacks` (passing `managedDirs` = all `updatedPacks` `installedDirs` plus `'reporig'` when `isDirectory(path.join(skillsRootDir, 'reporig'))`, and `removedDirs`) and at the end of `updateInstalledPacks` (passing `managedDirs` = all `resultPacks` `installedDirs` plus `'reporig'` when present, and `removedDirs` = old refreshed dirs no longer in `managedDirs`).
   3. In `buildHarnessNotes(config)`: when `harnesses.length === 0 && customHarnesses.length === 0`, return `['Universal repo layout: rules load from AGENTS.md (bridged via CLAUDE.md) and skills load from .agents/skills/ (linked at .claude/skills/).']`.
3. `skills/reporig/scripts/render-agents-md.mjs` and `skills/reporig/scripts/render-references.mjs`:
   1. Default `includeClaudeBridge = true` in `applyClaudeMd`.
   2. Replace `hasLinearAntigravity` with `hasLinearCliFallback: cfg.providers.issues.id === 'linear' && cfg.providers.issues.includeCliFallback === true` in `computeReferenceFlagsFromNormalized`.
   3. In `buildToolingSection`: omit `- **Harnesses:**`, render `- **Vendored skills:** Load repository skills from \`.agents/skills/\` (linked at \`.claude/skills/\`; run \`/reporig\` to reconfigure workflows or update vendored packs).`, and when `flags.hasLinearCliFallback` is `true` render `- **Linear CLI fallback:** Prefer the connected Linear MCP server when available in the current session.` with numbered sub-items `1.` referencing `.agents/references/linear-cli-shim.md` and `2.` referencing `<APP_DATA_DIR>/bin/linear` from `.agents/references/linear-cli.mjs`.
   4. In `render-references.mjs`: replace `'linear-antigravity-shim.md'` with `'linear-cli-shim.md'` in `MANAGED_REFERENCE_FILES`, add `'linear-antigravity-shim.md'` to `LEGACY_MANAGED_REFERENCE_FILES`, and rename `renderLinearAntigravityShimMd` to `renderLinearCliShimMd` (`# Linear CLI Fallback for Remote Agent Sessions`, keeping all 6 bootstrap steps and command table intact).
4. `skills/reporig/scripts/cli.mjs`:
   1. Delete `inferRepoHarnesses` and omit `harnesses` in `handlePreset`.
   2. Always pass `includeClaudeBridge: true` to `applyClaudeMd` in `handleApply`.
   3. When `skipSkills` is `true` in `handleApply`, still call `syncClaudeSkillsBridge({ cwd, managedDirs: ... })` so an existing `.agents/skills` gets linked if needed while a repo without `.agents/skills` stays free of dangling symlinks.
   4. Capture and restore `.claude` / `.claude/skills` state in `capturePreApplySnapshot` and `restorePreApplySnapshot` so failed `apply` runs leave zero `.claude` artifacts behind.
5. Re-sync dogfooded repo artifacts: write a temporary scratch config `/tmp/reporig-tj1967-dogfood.json` from `.agents/reporig.json` with `"harnesses": []` and `"providers.issues.includeCliFallback": true`, run `node skills/reporig/scripts/cli.mjs apply --cwd . --config /tmp/reporig-tj1967-dogfood.json --skip-skills`, remove `/tmp/reporig-tj1967-dogfood.json`, and update the dogfood expectations in `tests/skill-compliance.test.mjs` (`linear-cli-shim.md`, `cfg.harnesses` equals `[]`, `cfg.providers.issues.includeCliFallback` equals `true`).

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (all suites passing, `0` failures).

- [ ] **Step 5: Commit Task 2**

```bash
git add skills/reporig/scripts/ .agents/ AGENTS.md tests/schema.test.mjs tests/skills-manager.test.mjs tests/render-agents-md.test.mjs tests/render-references.test.mjs tests/cli-e2e.test.mjs tests/skill-compliance.test.mjs
git commit -m "feat(engine): add universal claude skills bridge and includeCliFallback (TJ-1967)"
```

---

### Task 3: Update `/reporig` `SKILL.md` and `README.md` for Universal Layout and Linear CLI Fallback Prompt

**Files:**
- Modify: `skills/reporig/SKILL.md:10-18,42-50,82-148,150-235`
- Modify: `README.md:13-20,44-78,111-125`
- Test: `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: Task 2 universal schema (`harnesses: []`, `providers.issues.includeCliFallback`), `.claude/skills` bridge, and `linear-cli-shim.md`
- Produces: Updated `skills/reporig/SKILL.md` and `README.md` matching universal repo layout and the Linear-only `includeCliFallback` prompt, verified by `tests/skill-compliance.test.mjs`

- [ ] **Step 1: Write failing compliance assertions in `tests/skill-compliance.test.mjs`**

Update `tests/skill-compliance.test.mjs` to assert:
1. `skills/reporig/SKILL.md` Stage 3 header is `### Stage 3: SDLC Providers` (no coding-harness interview step), documents universal `.agents/skills` + `.claude/skills` + `CLAUDE.md` generation, and prompts `"Include bundled zero-dependency Linear CLI fallback for remote agents without MCP?"` (`includeCliFallback`) when `linear` is selected.
2. Neither `skills/reporig/SKILL.md` nor `README.md` references legacy `linear-antigravity-shim.md` or instructs asking the user to pick active coding harnesses.
3. The JSON reference example in `skills/reporig/SKILL.md` validates under `validateConfig` with `harnesses: []` and `providers.issues.includeCliFallback: false`.

- [ ] **Step 2: Run `tests/skill-compliance.test.mjs` to verify it fails**

Run: `node --test tests/skill-compliance.test.mjs`
Expected: FAIL (`SKILL.md` still has `### Stage 3: Coding Harnesses and SDLC Providers`, references `linear-antigravity-shim.md`, lacks the `includeCliFallback` prompt, and has `harnesses: ['claude-code']` in the reference JSON).

- [ ] **Step 3: Update `skills/reporig/SKILL.md` and `README.md`**

1. `skills/reporig/SKILL.md`:
   1. In Core Rule 3 and Stage 4, note `.claude/skills` link alongside `.agents/skills/*`, `AGENTS.md`, and `CLAUDE.md` (and in Red Flags, keep `.claude/rules/` forbidden while allowing the managed `.claude/skills` link).
   2. In Setup Mode Optional Local Scan, drop `active harnesses,` from the scan purpose list so it recommends custom `<owner>/<repo>` skill packs, SDLC providers, or workflow overrides.
   3. Rename Stage 3 to `### Stage 3: SDLC Providers` with 4 slots (`Source Control`, `Issue Tracker`, `CI Pipeline`, `Specs and Plans Home`): under `Issue Tracker`, when `linear` is chosen, instruct asking optional `projectHint` and asking the yes/no question: *"Include bundled zero-dependency Linear CLI fallback for remote agents without MCP?"* (`providers.issues.includeCliFallback`, rendering `.agents/references/linear-cli-shim.md` and `.agents/references/linear-cli.mjs` when `true`).
   4. In Stage 4, Update Mode, `.agents/reporig.json` Reference Example (`"harnesses": []`, `"includeCliFallback": false`), and the Anti-Rationalization table, remove harness-selection prompts and update `linear-antigravity-shim.md` references to `linear-cli-shim.md` + `providers.issues.includeCliFallback: true`.
2. `README.md`:
   1. Update `Why reporig`, `Harness-native setup` table, `Setup Mode` Stage 3 (`SDLC Providers` + Linear CLI fallback yes/no), `Update Mode`, CLI table, and `Target repository artifacts` tree (showing `CLAUDE.md`, `.claude/skills -> ../.agents/skills`, and `.agents/`).

- [ ] **Step 4: Run full test suite and verify prose/secret hygiene**

Run: `npm test`
Expected: PASS (all test files passing, `0` failures, zero em dashes or spaced hyphens).

- [ ] **Step 5: Commit Task 3**

```bash
git add skills/reporig/SKILL.md README.md tests/skill-compliance.test.mjs
git commit -m "docs(skill): remove harness prompt and document universal layout (TJ-1967)"
```
