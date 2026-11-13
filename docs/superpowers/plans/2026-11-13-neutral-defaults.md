# Neutral Defaults, TestBotPro Decoupling, and Opt-In Local Scan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Strip author-specific defaults (`noEmDashes: true`, `['claude-code', 'antigravity']`, and `timothyjordan/testbotpro`) from `reporig` presets and docs while adding an opt-in local file scan during interactive Setup Mode (`TJ-1963`).

**Architecture:** Keep `cli.mjs` deterministic and strictly repo-scoped: neutralize `SDLC_PRESETS` and `CURATED_SKILLS` in `catalog.mjs`, infer repo-local harness markers in `cli.mjs preset` (falling back to `['claude-code']`), and remove `testbotpro-workflow.md` coupling from `render-agents-md.mjs` and `render-references.mjs` (while pruning legacy `testbotpro-workflow.md` on upgrade). Update `skills/reporig/SKILL.md` and `README.md` so preset descriptions stay neutral, em-dash setup callouts are removed (deferred to `TJ-1966`), and interactive Setup Mode offers an explicit opt-in scan of local harness/global files for tailored recommendations.

**Tech Stack:** Node.js 20+ native ESM (`node:fs`, `node:path`, `node:test`, `node:assert/strict`), `git` CLI, zero external npm dependencies.

**Spec:** `docs/superpowers/specs/2026-11-13-neutral-defaults-design.md`

## Global Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM only.
- Existing `.agents/reporig.json` files that set `writingStyle.noEmDashes: true` or include custom `<owner>/<repo>` packs (`kind: "verification"` or `"custom"`) must remain schema-valid and render cleanly.
- Managed `AGENTS.md` output must stay deterministic and within `<= 110` managed lines.
- Zero em dashes (`\u2014`) and zero spaced-hyphen sentence punctuation (`\x20--?\x20`) in all source files, markdown docs, tests, and generated output.
- Never read outside `<repo>` inside `cli.mjs` or without explicit user consent during interactive `/reporig` Setup Mode.
- Pre-commit gate: `npm test` must pass with zero failures before every commit.

## Review Focus

1. **Legacy `0.1.0` `testbotpro-workflow.md` left behind on upgrade:** Upgrading a repository that already has `.agents/references/testbotpro-workflow.md` must prune that legacy file during `syncReferences` rather than leaving a dead orphan on disk (tested in Task 1 `tests/render-references.test.mjs`).
2. **Custom `kind: "verification"` write-in pack rendering:** A config with a write-in verification pack (such as `acme/spec-oracle`) must validate and list that pack under `AGENTS.md` Tooling & references without emitting any dead `.agents/references/testbotpro-workflow.md` link (tested in Task 1 `tests/render-agents-md.test.mjs` and `tests/render-references.test.mjs`).
3. **Neutral preset `noEmDashes: false` vs explicit `noEmDashes: true` backward compatibility:** All four presets must default `writingStyle.noEmDashes` to `false` (omitting the em-dash bullet in fresh `AGENTS.md` renders), while configs that explicitly set `noEmDashes: true` still render the bullet (tested in Task 1 `tests/schema.test.mjs` and `tests/render-agents-md.test.mjs`).
4. **Repo-local harness marker inference in `cli.mjs preset`:** Repos containing `.cursor` and `.github/copilot-instructions.md` without Claude markers must infer `['cursor', 'github-copilot']`, while bare greenfield repos fall back to `['claude-code']` instead of `['claude-code', 'antigravity']` (tested in Task 1 `tests/cli-e2e.test.mjs`).
5. **Skill playbook neutrality and opt-in scan consent boundary:** `skills/reporig/SKILL.md` and `README.md` must have zero `"no em dashes"` / `writingStyle.noEmDashes` setup callouts and zero `timothyjordan/testbotpro` references, neutral reference JSON values, and an explicit opt-in prompt before reading local files outside `<repo>` (tested in Task 2 `tests/skill-compliance.test.mjs`).

---

### Task 1: Neutralize Engine Defaults, Decouple `testbotpro`, and Re-Sync Dogfood Artifacts

**Files:**
- Modify: `skills/reporig/scripts/catalog.mjs:114-142,186-267`
- Modify: `skills/reporig/scripts/schema.mjs:94-99`
- Modify: `skills/reporig/scripts/render-agents-md.mjs:206-213,418-455,503-519`
- Modify: `skills/reporig/scripts/render-references.mjs:13-20,79-116,191-265`
- Modify: `skills/reporig/scripts/cli.mjs:14-18,233-351,411-418`
- Modify: `.agents/reporig.json`, `AGENTS.md`, and remove `.agents/references/testbotpro-workflow.md` (via `cli.mjs apply --skip-skills`)
- Test: `tests/schema.test.mjs`, `tests/render-agents-md.test.mjs`, `tests/render-references.test.mjs`, `tests/cli-e2e.test.mjs`, `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: `inspectRepo(cwd)` in `skills/reporig/scripts/inspect.mjs`
- Produces:
  1. `CURATED_SKILLS` in `catalog.mjs` containing only `'pbakaus/impeccable'` and `'timothyjordan/a14y'`
  2. `SDLC_PRESETS[*].writingStyle` defaulting to `{ plainEnglish: true, noEmDashes: false }` across all 4 presets
  3. `buildConfigFromPreset(presetId, partialOverrides)` in `schema.mjs` defaulting `harnesses` to `['claude-code']` when neither `harnesses` nor `customHarnesses` is supplied
  4. `MANAGED_REFERENCE_FILES` in `render-references.mjs`: `['spine-precedence.md', 'playwright-e2e.md', 'linear-antigravity-shim.md', 'linear-cli.mjs']`, plus `LEGACY_MANAGED_REFERENCE_FILES = ['testbotpro-workflow.md']` pruned on `syncReferences` and snapshotted on rollback
  5. `computeReferenceFlags(config)` in `render-agents-md.mjs` returning `{ hasMultipleSpines, hasImpeccable, hasA14y, hasPlaywright, hasLinearAntigravity }`
  6. `inferRepoHarnesses(cwd)` in `cli.mjs` checking repo-local markers (`CLAUDE.md` or `.claude` -> `'claude-code'`, `.cursor` -> `'cursor'`, `.github/copilot-instructions.md` -> `'github-copilot'`, `.codex` -> `'codex'`), defaulting to `['claude-code']`

- [ ] **Step 1: Update engine tests with failing assertions for neutral defaults, `testbotpro` decoupling, legacy reference pruning, and harness marker inference**

Update the four engine test suites:
1. In `tests/schema.test.mjs`:
   1. Expect `Object.keys(CURATED_SKILLS)` to equal `['pbakaus/impeccable', 'timothyjordan/a14y']`.
   2. Assert every preset in `SDLC_PRESETS` produces `writingStyle: { plainEnglish: true, noEmDashes: false }` and default `harnesses: ['claude-code']` when `harnesses` is omitted in `buildConfigFromPreset(presetId)`, while explicit `writingStyle: { plainEnglish: true, noEmDashes: true }` and custom `kind: 'verification'` packs (`source: 'acme/spec-oracle'`) still pass `validateConfig`.
2. In `tests/render-agents-md.test.mjs`:
   1. Replace `timothyjordan/testbotpro` in `buildMaximalConfig()` with a generic write-in verification pack (`{ source: 'acme/spec-oracle', url: 'https://github.com/acme/spec-oracle.git', kind: 'verification', installedDirs: ['spec-oracle'], commitSha: '4444444', installedAt: '2026-11-12T12:00:00.000Z' }`).
   2. Expect `managed.lineCount >= 55 && managed.lineCount <= 95`, assert `acme/spec-oracle` appears under Tooling & references, assert `.agents/references/testbotpro-workflow.md` never appears, assert fresh presets omit the em-dash sentence in `## Writing style` while `buildMaximalConfig()` (`noEmDashes: true`) includes it, and expect `computeReferenceFlags(buildMaximalConfig())` to equal `{ hasMultipleSpines: true, hasImpeccable: true, hasA14y: true, hasPlaywright: true, hasLinearAntigravity: true }`.
3. In `tests/render-references.test.mjs`:
   1. Expect `MANAGED_REFERENCE_FILES` to equal `['spine-precedence.md', 'playwright-e2e.md', 'linear-antigravity-shim.md', 'linear-cli.mjs']`.
   2. Update `buildAllActiveConfig()` (4 managed files, using `acme/spec-oracle` as `kind: 'verification'`) and add an assertion in the pruning test that a pre-existing legacy `.agents/references/testbotpro-workflow.md` file on disk is pruned and reported in `removed`.
4. In `tests/cli-e2e.test.mjs`:
   1. In Test 1 (`preset --id adversarial-zero-trust` on `vite-ts-portal`), assert `draft.harnesses` equals `['claude-code']`, `draft.sdlc.writingStyle.noEmDashes` equals `false`, and `draft.skills.packs.map((p) => p.source)` equals `['obra/superpowers', 'pbakaus/impeccable', 'timothyjordan/a14y']`; keep a local `oracleRepo` (`source: 'acme/spec-oracle'`, `kind: 'verification'`) in step 3 to test custom verification pack vendoring without `testbotpro-workflow.md`.
   2. In Test 2, add a fixture repo containing `.cursor/rules` and `.github/copilot-instructions.md` and assert `cli.mjs preset` infers `harnesses: ['cursor', 'github-copilot']`.

- [ ] **Step 2: Run engine tests to verify they fail against current code**

Run: `node --test tests/schema.test.mjs tests/render-agents-md.test.mjs tests/render-references.test.mjs tests/cli-e2e.test.mjs`
Expected: FAIL (`CURATED_SKILLS` still contains `timothyjordan/testbotpro`, `noEmDashes` is `true`, `harnesses` defaults to `['claude-code', 'antigravity']`, and `MANAGED_REFERENCE_FILES` still includes `testbotpro-workflow.md`).

- [ ] **Step 3: Implement neutral catalog, schema, renderer, reference pruning, preset harness inference, and dogfood re-sync**

1. `skills/reporig/scripts/catalog.mjs`: Remove `'timothyjordan/testbotpro'` from `CURATED_SKILLS`; set `noEmDashes: false` across all four presets in `SDLC_PRESETS`.
2. `skills/reporig/scripts/schema.mjs`: Change the `buildConfigFromPreset` fallback `harnesses` array from `['claude-code', 'antigravity']` to `['claude-code']`.
3. `skills/reporig/scripts/render-agents-md.mjs`: Remove `hasTestbotpro` from `computeReferenceFlagsFromNormalized`, remove `tbpNote` from rule 4 (`4. **Verification oracle:** Verify against written specs as a black-box oracle rather than mirroring implementation details.${e2eClause}`), remove the hardcoded `if (flags.hasTestbotpro)` block, and include all non-spine packs other than `pbakaus/impeccable` and `timothyjordan/a14y` in `otherPacks` so custom `verification`, `craft`, and `custom` packs render under `- **Craft and domain packs:**`.
4. `skills/reporig/scripts/render-references.mjs`: Remove `'testbotpro-workflow.md'` from `MANAGED_REFERENCE_FILES` and delete `renderTestbotproWorkflowMd`; export `LEGACY_MANAGED_REFERENCE_FILES = ['testbotpro-workflow.md']` and prune any existing file in `[...MANAGED_REFERENCE_FILES, ...LEGACY_MANAGED_REFERENCE_FILES]` when inactive in `syncReferences`.
5. `skills/reporig/scripts/cli.mjs`: Import `LEGACY_MANAGED_REFERENCE_FILES` in `capturePreApplySnapshot` so rollback covers legacy managed references too; remove the `timothyjordan/testbotpro` block in `handlePreset`; add `inferRepoHarnesses(cwd)` checking `CLAUDE.md`/`.claude` -> `'claude-code'`, `.cursor` -> `'cursor'`, `.github/copilot-instructions.md` -> `'github-copilot'`, `.codex` -> `'codex'` (defaulting to `['claude-code']`) and pass `harnesses: inferRepoHarnesses(cwd)` to `buildConfigFromPreset`.
6. Re-sync this repository's dogfooded config via a temporary draft outside `.agents/reporig.json` that removes `timothyjordan/testbotpro` from `skills.packs` (keeping `obra/superpowers` and `writingStyle.noEmDashes: true`), run `node skills/reporig/scripts/cli.mjs apply --cwd . --config <tmp-draft> --skip-skills` (which updates `AGENTS.md`, `.agents/reporig.json`, and prunes `.agents/references/testbotpro-workflow.md`), delete `<tmp-draft>`, and update the dogfood pack assertion in `tests/skill-compliance.test.mjs` (`['obra/superpowers']`, removing `testbotpro-workflow.md` from required dogfood paths).

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (`77/77` tests passing, `0` failures).

- [ ] **Step 5: Commit Task 1**

```bash
git add skills/reporig/scripts/ .agents/ AGENTS.md tests/schema.test.mjs tests/render-agents-md.test.mjs tests/render-references.test.mjs tests/cli-e2e.test.mjs tests/skill-compliance.test.mjs
git commit -m "fix(engine): neutralize preset defaults and decouple testbotpro (TJ-1963)"
```

---

### Task 2: Update `SKILL.md` and `README.md` with Neutral Playbook and Opt-In Local Scan

**Files:**
- Modify: `skills/reporig/SKILL.md:10-18,41-95,146-233`
- Modify: `README.md:58-70,95-124`
- Test: `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: Updated `CURATED_SKILLS`, `SDLC_PRESETS`, and `MANAGED_REFERENCE_FILES` from Task 1
- Produces: Neutral `skills/reporig/SKILL.md` and `README.md` passing CSO, neutrality, consent-boundary, and prose-hygiene checks

- [ ] **Step 1: Write failing compliance assertions in `tests/skill-compliance.test.mjs`**

Add assertions in `tests/skill-compliance.test.mjs` verifying that:
1. Neither `skills/reporig/SKILL.md` nor `README.md` contains `testbotpro` (case-insensitive) or `"no em dashes"` / `writingStyle.noEmDashes`.
2. `skills/reporig/SKILL.md` Core Rules explicitly require presenting presets neutrally from `catalog.mjs` without injecting personal rules.
3. `skills/reporig/SKILL.md` Setup Mode includes an opt-in local file scan offer (`~/.claude`, `~/.gemini`, `~/.agents`, `~/.codex`, `~/.cursor`) and explicitly forbids reading outside `<repo>` unless the user opts in.
4. The JSON reference example in `skills/reporig/SKILL.md` is valid under `validateConfig` and uses neutral defaults (`harnesses: ['claude-code']`, `sdlc.prGate: 'pr-with-test-plan'`, `sdlc.writingStyle.noEmDashes: false`, `providers.issues.id: 'github-issues'`, `skills.packs` containing only `'obra/superpowers'`).

- [ ] **Step 2: Run `tests/skill-compliance.test.mjs` to verify it fails**

Run: `node --test tests/skill-compliance.test.mjs`
Expected: FAIL (`SKILL.md` and `README.md` still mention `timothyjordan/testbotpro`, `"no em dashes"`, `writingStyle.noEmDashes`, and lack the opt-in local scan rule).

- [ ] **Step 3: Update `skills/reporig/SKILL.md` and `README.md`**

1. In `skills/reporig/SKILL.md`:
   1. Add Core Rule 6 (**Neutral presets, explicit runtime recommendations**): Present `SDLC_PRESETS`, `CURATED_SPINES`, and `CURATED_SKILLS` strictly from their neutral definitions in `catalog.mjs`. Never bake personal prose rules or unconfigured tools into preset descriptions; surface user-specific recommendations only from existing repo files, global rules already loaded in session context, or an opt-in local scan.
   2. In **Setup Mode**, right after summarizing `inspect` signals and before Stage 1, add **Optional Local Scan**: ask whether the user wants `/reporig` to scan local agent files (`~/.claude/`, `~/.gemini/`, `~/.agents/`, `~/.codex/`, `~/.cursor/`, and local repo docs) to suggest harnesses, custom `<owner>/<repo>` skill packs, providers, or workflow overrides. Only read paths outside `<repo>` when the user says yes; if they decline, stay strictly inside `<repo>` (using only session-loaded context if already present).
   3. In **Stage 1 Bucket B**, list `pbakaus/impeccable`, `timothyjordan/a14y`, and custom GitHub `<owner>/<repo>` or git URL write-ins (`kind: "verification"`, `"craft"`, or `"custom"`), with zero `testbotpro` mention.
   4. In **Stage 2**, remove `, plain English with no em dashes` from `adversarial-zero-trust`, and replace `writingStyle.noEmDashes` in step 3's override list with `writingStyle.plainEnglish`.
   5. In **`.agents/reporig.json` Reference Example**, set `"harnesses": ["claude-code"]`, `"prGate": "pr-with-test-plan"`, `"writingStyle": { "plainEnglish": true, "noEmDashes": false }`, `"issues": { "id": "github-issues", "projectHint": null, "customName": null, "notes": null }`, and `"packs"` to `obra/superpowers` only.
   6. Add an Anti-Rationalization row against scanning `$HOME` without opt-in or rewriting neutral preset descriptions around one user's global rules.
2. In `README.md`:
   1. Update Stage 1 Bucket B (`pbakaus/impeccable`, `timothyjordan/a14y`, and custom `<owner>/<repo>` verification or craft write-ins) and note the optional local scan in Setup Mode.
   2. Update the Repository Layout comments (`.agents/references/` comments list `spine-precedence, playwright, linear` without `testbotpro`).

- [ ] **Step 4: Run full test suite and dry-run pack check**

Run: `npm test`
Expected: PASS (`78/78` or all tests passing with `0` failures, including `pack.test.mjs` and `skill-compliance.test.mjs`).

- [ ] **Step 5: Commit Task 2**

```bash
git add skills/reporig/SKILL.md README.md tests/skill-compliance.test.mjs
git commit -m "docs(skill): remove personal callouts and add opt-in local scan (TJ-1963)"
```
