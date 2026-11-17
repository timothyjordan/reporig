# Three-Tier Progressive Disclosure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce Three-Tier Progressive Disclosure across assembled `AGENTS.md` files, ship the read-only `/reporig-audit` slash command (`cli.mjs audit`), and adapt existing monolithic `AGENTS.md` files into Tier 1 pointers plus Tier 2/3 references during both `/reporig` Setup Mode and Update Mode (`TJ-1960`).

**Architecture:** Tighten Tier 1 budgets and scaffold a `## Context map` in `render-agents-md.mjs` (dogfooded on `reporig` itself with `.agents/references/architecture.md`), build a deterministic 3-tier context analyzer in `skills/reporig/scripts/audit.mjs` exposed via `cli.mjs audit`, package `skills/reporig-audit/SKILL.md` as a single-sourced sibling skill auto-vendored alongside `reporig` via `SELF_SKILL_NAMES`, and add scratch-staged `--write-reference` and `--write-scoped-agents` flags on `cli.mjs apply` plus a veto-persistent `hygiene:progressive-disclosure` live detector in `upgrades.mjs`.

**Tech Stack:** Node.js 20+ native ESM (`node:fs`, `node:path`, `node:buffer`, `node:util`, `node:child_process`, `node:test`, `node:assert/strict`), `git` CLI, zero external npm dependencies.

**Spec:** `docs/superpowers/specs/2026-11-16-three-tier-progressive-disclosure-design.md`

## Global Constraints

1. Zero external npm runtime dependencies; Node.js 20+ native ESM and `git` CLI only.
2. Preserve `inspectRepo` top-level JSON keys (`EXPECTED_TOP_KEYS`, including `stackSignals`), `.agents/reporig.json` `schemaVersion: 1` compatibility, and existing `cli.mjs` subcommand flags and JSON contracts.
3. Tier 1 budgets: `TARGET_TOTAL_LINE_BUDGET = 100`, `TOTAL_LINE_BUDGET = 130`, `MANAGED_LINE_BUDGET = 85`, `TOTAL_BYTE_BUDGET = 16_000`.
4. Never duplicate JS scripts into `skills/reporig-audit/`; `reporig-audit` resolves `../reporig/scripts/cli.mjs` (falling back to `<repo>/.agents/skills/reporig/scripts/cli.mjs`, then `npx --yes reporig`).
5. Never auto-write extracted agent runbooks into `docs/`; link existing `docs/*` files in place and write extracted references to `.agents/references/<name>.md` (or `<rel-dir>/AGENTS.md` for directory-scoped rules) from scratch files outside target paths with full `--dry-run` preview and failure rollback.
6. Zero em dashes (`\u2014`), zero spaced hyphens (`/\x20--?\x20/`), and zero secret tokens across all scripts, skills, docs, specs, plans, dogfooded artifacts, and tests.
7. Do not modify `skills/reporig/scripts/templates/`.
8. Pre-commit gate: `npm test` must pass with zero failures before every commit (run outside network/localhost sandbox restrictions so `tests/linear-cli.test.mjs` localhost mock server tests also pass).

## Review Focus

1. **Lazy output directories vs genuinely broken pointers:** A freshly rigged repo whose `docs/superpowers/specs/`, `docs/superpowers/plans/`, `docs/solutions/`, `.agents/skills/`, or `.claude/skills/` directories do not exist yet must report `brokenPointers: []` and `status: "healthy"`, whereas a missing explicit file pointer such as `` `.agents/references/missing.md` `` or `[API](docs/missing-api.md)` must populate `brokenPointers` and emit `broken-context-pointers` (tested in Task 2 `tests/audit.test.mjs` and Task 4 `tests/cli-e2e.test.mjs`).
2. **Code fences, shell commands, globs, and angle-bracket placeholders in `AGENTS.md`:** Backticked commands (`pnpm test:e2e`), globs (`drizzle/migrations/**`, `.agents/references/*.md`), placeholders (`.agents/references/<topic>.md`, `<APP_DATA_DIR>/bin/linear`), and paths inside fenced ` ``` ` code blocks must never be parsed as broken repository pointers (tested in Task 2 `tests/audit.test.mjs`).
3. **Self-skill protection and standalone resilience for `reporig-audit`:** Having `.agents/skills/reporig-audit/SKILL.md` present must not trigger `brownfield.hasFootprint` or appear in `brownfield.skills.customSkills`; passing `reporig-audit` in `--prune-skills` or `--adopt-skills` must never delete or overwrite it; and `vendorSelfSkillDirectory` must succeed cleanly even when `selfSkillDir` has no sibling `../reporig-audit` folder (tested in Task 3 `tests/inspect.test.mjs` and `tests/skills-manager.test.mjs`).
4. **Validation, symlink containment, and rollback on `--write-reference` and `--write-scoped-agents`:** Reject in-place scratch paths (`<cwd>/.agents/references/<name>`), reserved `MANAGED_REFERENCE_FILES` names, escaping symlinks or reserved dirs (`.git`, `.agents`, `.claude`, `node_modules`) in `<rel-dir>`, and `reporig` fences inside scoped `AGENTS.md` with zero disk writes; and roll back newly written custom references and scoped `AGENTS.md` files if `syncSkillPacks` fails during `apply` (tested in Task 4 `tests/cli-e2e.test.mjs`).
5. **Update Mode `hygiene:progressive-disclosure` veto persistence vs post-setup regression:** Declining 3-tier migration during Setup (`preset` baseline) or vetoing `hygiene:progressive-disclosure` via `ack-upgrades` suppresses repeat prompts via `evaluatedUpgrades`, while a repo that started clean at `preset` time and later grew a 45-line inline wiki section in `AGENTS.md` surfaces `hygiene:progressive-disclosure` on `check-upgrades` (tested in Task 4 `tests/upgrades.test.mjs`).

---

### Task 1: Tighten Tier 1 `AGENTS.md` Assembly, `## Context map` Scaffolding, and Dogfooded Architecture Extraction

**Files:**
- Modify: `skills/reporig/scripts/render-agents-md.mjs:9-16,388-466,515-610,665-785`
- Create: `.agents/references/architecture.md`
- Modify: `AGENTS.md`
- Test: `tests/render-agents-md.test.mjs`, `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: `CURATED_SPINES`, `SPINE_STAGES`, `SPINE_STAGE_LABELS` from `skills/reporig/scripts/catalog.mjs`; `validateConfig` from `skills/reporig/scripts/schema.mjs`
- Produces:
  1. Exported budget constants in `skills/reporig/scripts/render-agents-md.mjs`:
     1. `TARGET_TOTAL_LINE_BUDGET = 100`
     2. `MANAGED_LINE_BUDGET = 85`
     3. `TOTAL_LINE_BUDGET = 130`
     4. `TOTAL_BYTE_BUDGET = 16_000`
  2. Compressed `buildToolingSection(cfg, flags)` in `render-agents-md.mjs`:
     1. 1-line `Linear CLI fallback` pointer naming `.agents/references/linear-cli-shim.md` and `.agents/references/linear-cli.mjs`.
     2. 1-line `Spine precedence` pointer naming `.agents/references/spine-precedence.md` and joining `formatSpineStageSummary(stage, owner, spinePacks)` with `'; '`.
     3. Uniform `Craft and domain packs` bullet listing up to 5 non-spine `pack.source` values (`Apply \`s1\`, \`s2\` from \`.agents/skills/\`.`) and appending `(and <N> more in \`.agents/reporig.json\`)` before `from \`.agents/skills/\`.` when `> 5` non-spine packs are configured.
  3. `applyAgentsMd({ existingContent = null, nonManagedHeader = null, config, contextPointers = [] })` scaffolding a `## Context map` section between `## This project` and `## Repo boundaries` when `existingContent === null && nonManagedHeader === null`.

- [ ] **Step 1: Write failing tests in `tests/render-agents-md.test.mjs`**

1. Import `TARGET_TOTAL_LINE_BUDGET`, `MANAGED_LINE_BUDGET`, `TOTAL_LINE_BUDGET`, `TOTAL_BYTE_BUDGET` from `../skills/reporig/scripts/render-agents-md.mjs` and assert `100`, `85`, `130`, `16000`.
2. Update budget threshold assertions in `tests/render-agents-md.test.mjs` from `110` / `160` / `20000` to `85` / `130` / `16000` (adjusting `oversizedHeader`, `longHumanSection`, `byteOversizedResult`, and `oversizedManagedConfig` fixture sizes as needed to test exact `> 85` managed lines, `> 130` total lines, and `> 16000` bytes warnings).
3. Assert freshly scaffolded `AGENTS.md` (`existingContent: null`) contains `^## Context map$`m, routes to configured `specsDir` and `plansDir`, renders supplied `contextPointers: [{ label: 'Architecture', path: '.agents/references/architecture.md' }]`, and emits the fallback `- **Deep references:**` hint when `contextPointers` is empty.
4. Assert `renderManagedBlock` with 8 non-spine `#subpack` craft/verification packs stays `<= 85` lines, renders a single `- **Craft and domain packs:**` line capped at the first 5 backticked sources plus `(and 3 more in \`.agents/reporig.json\`)`, renders `Linear CLI fallback` on 1 line, and renders `Spine precedence` on 1 line while still matching `Discovery and Spec Authoring: \`mattpocock/skills\` (\`grill-me\`)` when `selectedSkills: ['grill-me']` is set.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/render-agents-md.test.mjs`
Expected: FAIL (`TARGET_TOTAL_LINE_BUDGET` is undefined, `## Context map` is absent, and budgets are still `110` / `160` / `20000`).

- [ ] **Step 3: Implement Tier 1 compression and `## Context map` in `render-agents-md.mjs` and dogfood on `AGENTS.md` + `.agents/references/architecture.md`**

1. Update `skills/reporig/scripts/render-agents-md.mjs` per Spec Section 5.1 (exporting the 4 budget constants, compressing `Linear CLI fallback`, `Spine precedence`, and `Craft and domain packs` in `buildToolingSection`, and updating `buildScaffoldedHumanHeader(cfg, contextPointers)` and `applyAgentsMd`).
2. Create `.agents/references/architecture.md` documenting `reporig`'s runtime stack and module layout (`skills/reporig/SKILL.md`, `skills/reporig/scripts/*.mjs`, `tests/*.test.mjs`, `plugin.json`, `.claude-plugin/plugin.json`).
3. Update `AGENTS.md` non-managed header to replace the inline module list with `## Context map` pointing to `docs/superpowers/specs/`, `docs/superpowers/plans/`, `.agents/references/architecture.md`, `skills/reporig/`, and `tests/`, and re-render its managed fence with `applyAgentsMd` so `AGENTS.md` matches `applyAgentsMd({ existingContent: agentsMd, config })` byte-for-byte under 75 total lines.
4. Add `.agents/references/architecture.md` to `checkedFiles` in `tests/skill-compliance.test.mjs`.

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (`0` failures across all test suites, including `tests/skill-compliance.test.mjs` self-dogfooding checks).

- [ ] **Step 5: Commit Task 1**

```bash
git -C .worktrees/tj-1960 add docs/superpowers/plans/2026-11-17-three-tier-progressive-disclosure.md skills/reporig/scripts/render-agents-md.mjs .agents/references/architecture.md AGENTS.md tests/render-agents-md.test.mjs tests/skill-compliance.test.mjs
git -C .worktrees/tj-1960 commit -m "feat(renderer): enforce tier-1 AGENTS.md budgets and context map (TJ-1960)"
```

---

### Task 2: Deterministic Three-Tier Progressive Disclosure Audit Engine (`audit.mjs` + `cli.mjs audit`)

**Files:**
- Create: `skills/reporig/scripts/audit.mjs`
- Modify: `skills/reporig/scripts/cli.mjs:54-68,193-205`
- Modify: `tests/pack.test.mjs:25-40`
- Create: `tests/audit.test.mjs`

**Interfaces:**
- Consumes: `TARGET_TOTAL_LINE_BUDGET`, `TOTAL_LINE_BUDGET`, `MANAGED_LINE_BUDGET`, `TOTAL_BYTE_BUDGET`, `scanFenceMarkers`, `hasValidReporigFence` from `./render-agents-md.mjs`; `MANAGED_REFERENCE_FILES`, `LEGACY_MANAGED_REFERENCE_FILES` from `./render-references.mjs`; `findCaseInsensitiveRootFile` from `./inspect.mjs`; `parseConfigFile` from `./schema.mjs`
- Produces:
  1. `auditRepo(cwd) -> AuditReport` in `skills/reporig/scripts/audit.mjs` returning the exact JSON schema in Spec Section 5.2 (`ok`, `status`, `needsProgressiveDisclosureMigration`, `budgets`, `tier1`, `tier2`, `tier3`, `findings`).
  2. `validateAgentsMdPointers(markdown, cwd, options = {}) -> { referencedPaths: Array<{ path: string, exists: boolean, line: number }>, brokenPointers: Array<{ path: string, line: number }> }` exported from `skills/reporig/scripts/audit.mjs`, where `options` supports `{ additionalValidPaths?: Iterable<string>, removedPaths?: Iterable<string>, lazyDirs?: Iterable<string> }` so `cli.mjs apply` (Task 4) can validate staged dry-run pointers before writing files.
  3. `discoverScaffoldContextPointers(cwd, options = {}) -> Array<{ label: string, path: string }>` exported from `skills/reporig/scripts/audit.mjs` for Task 4 greenfield `apply`.
  4. `node <skill-dir>/scripts/cli.mjs audit [--cwd <repo>]` subcommand in `cli.mjs` exiting `0` with the JSON report.

- [ ] **Step 1: Write failing tests in `tests/audit.test.mjs` and `tests/pack.test.mjs`**

1. Add `'skills/reporig/scripts/audit.mjs'` to `requiredPaths` and the prose style check list in `tests/pack.test.mjs`.
2. Create `tests/audit.test.mjs` testing:
   1. Healthy rigged repository (freshly scaffolded `AGENTS.md` + `CLAUDE.md` `@AGENTS.md` bridge, even when lazy directories `docs/superpowers/specs/`, `docs/superpowers/plans/`, `docs/solutions/`, `.agents/skills/`, and `.claude/skills/` do not exist on disk yet) returns `status: "healthy"`, `needsProgressiveDisclosureMigration: false`, `brokenPointers: []`, and `findings: []`.
   2. Missing `AGENTS.md` returns `status: "needs-migration"`, `findings` containing `missing-agents-md`, and `needsProgressiveDisclosureMigration: false` when `otherAlwaysOnFiles` is empty (or `true` when standalone `CLAUDE.md` / `.cursorrules` exist).
   3. Bloated 180-line `AGENTS.md` with a 40-line `## Database Migration Runbook` section, an ASCII tree (`├── src/`), standalone non-bridge `CLAUDE.md`, `.cursorrules`, an always-on `.cursor/rules/global.mdc` (`alwaysApply: true`), a glob-scoped `.cursor/rules/ui.mdc` (`globs: ["src/**/*.tsx"]`), a broken pointer `` `.agents/references/missing.md` ``, and an unindexed `docs/architecture.md` returns `status: "needs-migration"`, `needsProgressiveDisclosureMigration: true`, `tier2.scopedRuleFiles: ['.cursor/rules/ui.mdc']`, and exact findings `tier1-over-ceiling`, `monolithic-wiki-sections` (naming `## Database Migration Runbook`), `broken-context-pointers` (naming `.agents/references/missing.md`), `fragmented-always-on-files`, and `missing-context-map` (naming `docs/architecture.md`).
   4. Code fences, shell commands (`pnpm test:unit`), globs (`src/generated/**`, `.agents/references/*.md`), and placeholders (`.agents/references/<topic>.md`, `<APP_DATA_DIR>/bin/linear`) inside `AGENTS.md` never trigger `brokenPointers`; and referencing `docs/superpowers/specs/` or `docs/solutions/` as a directory covers dated child `.md` files inside those directories so they do not appear in `unindexedDocs`.
   5. Tier 1/2 skill diagnostics: 45 installed skills in `.agents/skills/` with an unfiltered multi-skill pack (`installedDirs` length 18, no `selectedSkills`) triggers `skill-metadata-bloat` listing that pack in `unfilteredMultiSkillPacks`; a 540-line `SKILL.md` triggers `oversized-skill-bodies`; and a 125-line `packages/api/AGENTS.md` triggers `nested-agents-md-bloated`.
   6. Running `cli.mjs audit --cwd <REPO_ROOT>` on `timothyjordan/reporig` itself exits `0` with `status: "healthy"` and `findings: []`, and `audit.mjs` + `audit.test.mjs` contain zero em dashes and zero spaced hyphens.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/audit.test.mjs tests/pack.test.mjs`
Expected: FAIL (`Cannot find module '../skills/reporig/scripts/audit.mjs'`).

- [ ] **Step 3: Implement `skills/reporig/scripts/audit.mjs` and wire `audit` into `skills/reporig/scripts/cli.mjs`**

1. Implement `auditRepo`, `validateAgentsMdPointers`, and `discoverScaffoldContextPointers` in `skills/reporig/scripts/audit.mjs` per Spec Section 5.2:
   1. Default lazy directories in pointer resolution: `.agents/skills`, `.claude/skills`, `docs/solutions`, `docs/specs`, `docs/plans`, `docs/superpowers/specs`, `docs/superpowers/plans`, plus `config.providers.specs.specsDir` and `config.providers.specs.plansDir` when `.agents/reporig.json` is valid.
   2. Parse `.cursor/rules/*` YAML frontmatter for `globs` and `alwaysApply` to split always-on Tier 1 Cursor rules from scoped Tier 2 Cursor rules.
   3. Compute `estimatedMetadataTokens` from YAML frontmatter byte lengths (`Math.ceil(bytes / 4)`) across installed skills and `combinedAlwaysOnTokens = estimatedAlwaysOnTokens + estimatedMetadataTokens`.
2. Add `'audit'` to `SUBCOMMANDS` in `skills/reporig/scripts/cli.mjs` and implement `handleAudit(restArgs)` accepting `--cwd <dir>` and calling `writeJson(auditRepo(cwd), 0)`.

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (`0` failures across all test suites).

- [ ] **Step 5: Commit Task 2**

```bash
git -C .worktrees/tj-1960 add skills/reporig/scripts/audit.mjs skills/reporig/scripts/cli.mjs tests/audit.test.mjs tests/pack.test.mjs
git -C .worktrees/tj-1960 commit -m "feat(audit): add deterministic three-tier context audit engine and CLI (TJ-1960)"
```

---

### Task 3: Sibling `/reporig-audit` Skill, Multi-Skill Self-Vendoring, and Brownfield Guards

**Files:**
- Create: `skills/reporig-audit/SKILL.md`
- Modify: `skills/reporig/scripts/catalog.mjs:1-25`
- Modify: `skills/reporig/scripts/skills-manager.mjs:148-206,878-945,1304-1445,1850-2000`
- Modify: `skills/reporig/scripts/inspect.mjs:1228-1275,1475-1495`
- Modify: `plugin.json`
- Modify: `tests/pack.test.mjs:25-40`
- Test: `tests/skills-manager.test.mjs`, `tests/inspect.test.mjs`, `tests/pack.test.mjs`, `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: `audit` subcommand from Task 2
- Produces:
  1. `export const SELF_SKILL_NAMES = ['reporig', 'reporig-audit'];` in `skills/reporig/scripts/catalog.mjs`.
  2. Self-vendoring in `skills-manager.mjs` (`vendorSelfSkillDirectory` and `cloneAndVendorSelfFromRemote`) installing both `reporig` and `reporig-audit` (when sibling `../reporig-audit/SKILL.md` or `selfCloneDir/skills/reporig-audit/SKILL.md` exists) with `.reporig-sha`, registering both in `syncClaudeSkillsBridge` `managedDirs` and `claimedDirs`, and guarding all `SELF_SKILL_NAMES` from `--adopt-skills`, `--migrate-claude-skills`, `--prune-skills`, and pack collisions.
  3. Brownfield inspection in `inspect.mjs` ignoring all `SELF_SKILL_NAMES` (both `reporig` and `reporig-audit`) in `classifyBrownfieldSkills`, `parseSkillsLock`, and `inspectBrownfield` `hasFootprint`.
  4. `skills/reporig-audit/SKILL.md` exposing `/reporig-audit` across harnesses.

- [ ] **Step 1: Write failing tests in `tests/skills-manager.test.mjs`, `tests/inspect.test.mjs`, `tests/pack.test.mjs`, and `tests/skill-compliance.test.mjs`**

1. In `tests/pack.test.mjs`: add `'skills/reporig-audit/SKILL.md'` to `requiredPaths`.
2. In `tests/skills-manager.test.mjs`:
   1. Verify `syncSkillPacks` with `selfSkillDir` pointing to `REPO_ROOT/skills/reporig` vendors both `.agents/skills/reporig/SKILL.md` and `.agents/skills/reporig-audit/SKILL.md` (with `.reporig-sha` in both) and links both in `.claude/skills` (including per-skill bridge mode), while still succeeding cleanly when a synthetic `selfSkillDir` fixture has only `reporig/SKILL.md` without a sibling `reporig-audit` folder.
   2. Verify `updateInstalledPacks` from a remote self-clone containing both `skills/reporig` and `skills/reporig-audit` updates both directories and `.reporig-sha` files.
   3. Verify `pruneSkills: ['reporig-audit']` and `adoptSkills: ['reporig-audit']` ignore `reporig-audit` (never deleting or overwriting it), and a custom pack containing a skill named `reporig-audit` collision-prefixes instead of overwriting `.agents/skills/reporig-audit`.
3. In `tests/inspect.test.mjs`: verify a repo containing `.agents/skills/reporig/SKILL.md` and `.agents/skills/reporig-audit/SKILL.md` without `.agents/reporig.json` sets `brownfield.hasFootprint: false` and `brownfield.skills.customSkills: []`.
4. In `tests/skill-compliance.test.mjs`: add a compliance test for `skills/reporig-audit/SKILL.md` verifying valid CSO frontmatter (`name: 'reporig-audit'`, `description` starting with `'Use when '` `<= 500` chars with zero leaked internal terms), `<reporig-dir>` / `cli.mjs audit` resolution order, read-only guarantee, `selectedSkills` bloat recommendation guidance, and add `skills/reporig-audit/SKILL.md` to `checkedFiles` for zero em dashes, zero spaced hyphens, and zero secrets.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/pack.test.mjs tests/inspect.test.mjs tests/skills-manager.test.mjs tests/skill-compliance.test.mjs`
Expected: FAIL (`skills/reporig-audit/SKILL.md` does not exist yet and `reporig-audit` is treated as a custom brownfield skill).

- [ ] **Step 3: Implement `SELF_SKILL_NAMES`, multi-skill self-vendoring, brownfield guards, `skills/reporig-audit/SKILL.md`, and `plugin.json`**

1. Export `SELF_SKILL_NAMES = ['reporig', 'reporig-audit']` (and `isSelfSkillName(name)` helper if convenient) from `skills/reporig/scripts/catalog.mjs`.
2. Update `skills/reporig/scripts/skills-manager.mjs` and `skills/reporig/scripts/inspect.mjs` per Spec Section 5.3.3 so every guard that previously checked `name === 'reporig'` checks `SELF_SKILL_NAMES.includes(name)`, and both `vendorSelfSkillDirectory` and `cloneAndVendorSelfFromRemote` vendor `reporig` plus sibling `reporig-audit` when present.
3. Create `skills/reporig-audit/SKILL.md` per Spec Section 5.3.1 (using numbered sub-lists rather than indented `-` bullets so zero spaced hyphens exist).
4. Add an audit prompt (`"Run /reporig-audit to evaluate AGENTS.md and skills for three-tier progressive disclosure"`) to `plugin.json` `suggestedPrompts`.

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (`0` failures across all test suites).

- [ ] **Step 5: Commit Task 3**

```bash
git -C .worktrees/tj-1960 add skills/reporig-audit/SKILL.md skills/reporig/scripts/catalog.mjs skills/reporig/scripts/skills-manager.mjs skills/reporig/scripts/inspect.mjs plugin.json tests/pack.test.mjs tests/skills-manager.test.mjs tests/inspect.test.mjs tests/skill-compliance.test.mjs
git -C .worktrees/tj-1960 commit -m "feat(skill): add /reporig-audit skill and multi-skill self-vendoring (TJ-1960)"
```

---

### Task 4: Atomic Extraction Flags on `cli.mjs apply`, Update Mode `hygiene:progressive-disclosure`, `/reporig` Playbook, and `README.md`

**Files:**
- Modify: `skills/reporig/scripts/cli.mjs:520-1120`
- Modify: `skills/reporig/scripts/upgrades.mjs:620-730`
- Modify: `skills/reporig/SKILL.md:10-60,125-225,295-344`
- Modify: `README.md:10-20,50-135`
- Test: `tests/upgrades.test.mjs`, `tests/cli-e2e.test.mjs`, `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: `auditRepo`, `validateAgentsMdPointers`, `discoverScaffoldContextPointers` from `./audit.mjs`; `SELF_SKILL_NAMES` from `./catalog.mjs`; `MANAGED_REFERENCE_FILES`, `LEGACY_MANAGED_REFERENCE_FILES` from `./render-references.mjs`
- Produces:
  1. `cli.mjs apply` repeatable flags:
     1. `--write-reference <name>=<scratch-path>` (`multiple: true`): validates `name` against `/^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/`, rejects `MANAGED_REFERENCE_FILES` and `LEGACY_MANAGED_REFERENCE_FILES`, rejects duplicate names, rejects missing or in-place `<scratch-path>`, verifies symlink containment in `<cwd>/.agents/references/`, previews `referencesWouldWriteCustom: string[]` on `--dry-run`, writes and reports `referencesWrittenCustom: string[]` on `apply`, and snapshots/restores on error.
     2. `--write-scoped-agents <rel-dir>=<scratch-path>` (`multiple: true`): validates `<rel-dir>` inside `realpath(cwd)` (existing directory, no `.` / `..` / leading `/` / backslashes / escaping symlinks / reserved top-level dirs `.git`, `.agents`, `.claude`, `node_modules`, `.worktrees`, `.superpowers`), rejects duplicate `<rel-dir>`, missing or in-place `<scratch-path>`, and `reporig` fence markers inside scratch content, previews `scopedAgentsWouldWrite: string[]` on `--dry-run`, writes and reports `scopedAgentsWritten: string[]` on `apply`, and snapshots/restores on error.
  2. Greenfield `contextPointers` population via `discoverScaffoldContextPointers` when `existingAgentsMd === null && nonManagedHeader === null`, plus post-render `validateAgentsMdPointers` warnings appended to `apply` `warnings` on both `--dry-run` and real `apply`.
  3. Live hygiene detector `hygiene:progressive-disclosure` in `upgrades.mjs` (`detectLiveSignals` + `collectBaselineEvaluatedIds`) firing when `cwd` is provided and `auditRepo(cwd).needsProgressiveDisclosureMigration === true`.
  4. Updated `skills/reporig/SKILL.md` (`/reporig audit` in Step 0, `cli.mjs audit` in Brownfield Inventory, 3-tier adaptation in Setup Stage 4 and Update Step 2/3, Anti-Rationalization and Red Flags) and `README.md`.

- [ ] **Step 1: Write failing tests in `tests/upgrades.test.mjs`, `tests/cli-e2e.test.mjs`, and `tests/skill-compliance.test.mjs`**

1. In `tests/upgrades.test.mjs`:
   1. Verify `evaluateRepoUpgrades` emits `hygiene:progressive-disclosure` (`kind: 'veto'`, `category: 'hygiene'`, `changesConfig: false`, `requiresApply: true`, `trackInEvaluated: true`) when `cwd` has a 165-line `AGENTS.md` or a 35-line inline wiki section, and omits it when `AGENTS.md` is healthy.
   2. Verify `collectBaselineEvaluatedIds(cwd, inspection)` includes `'hygiene:progressive-disclosure'` when `cwd` already has bloated `AGENTS.md` at setup time (suppressing repeat nagging if declined) and omits `'hygiene:progressive-disclosure'` when `cwd` starts healthy (so post-setup bloat is caught later, and `ack-upgrades` persists a user veto).
2. In `tests/cli-e2e.test.mjs`:
   1. End-to-end 3-tier migration test: start with a 190-line monolithic `AGENTS.md` + `packages/api/` directory; run `cli.mjs audit` (`needs-migration`); run `cli.mjs apply --dry-run` with `--non-managed-header`, `--write-reference database-runbook.md=<scratch1>`, and `--write-scoped-agents packages/api=<scratch2>` verifying zero disk writes, `referencesWouldWriteCustom: ['database-runbook.md']`, `scopedAgentsWouldWrite: ['packages/api/AGENTS.md']`, and `warnings: []`; run real `apply` and re-run `cli.mjs audit` confirming `status: "healthy"` and both `.agents/skills/reporig` and `.agents/skills/reporig-audit` vendored.
   2. Validation & broken-pointer warning tests: reject in-place scratch path, managed reference name (`linear-cli-shim.md`), escaping symlink in `--write-scoped-agents`, and fenced scoped `AGENTS.md` with exit `1` and zero disk writes; verify a broken pointer in `--non-managed-header` surfaces a warning in `apply --dry-run` `warnings`.
   3. Rollback test: when pack cloning fails during `apply` with `--write-reference` and `--write-scoped-agents`, verify newly created `.agents/references/<name>.md` and `<rel-dir>/AGENTS.md` (and prior contents when overwriting an existing custom reference) are restored cleanly.
3. In `tests/skill-compliance.test.mjs`:
   1. Assert `skills/reporig/SKILL.md` invokes `node <skill-dir>/scripts/cli.mjs audit`, routes `/reporig audit` read-only in Step 0, documents `--write-reference` and `--write-scoped-agents` in Setup Mode Brownfield Reconciliation and Update Mode `hygiene:progressive-disclosure` handling, and documents `reporig-audit` in `README.md`.
   2. Add `docs/superpowers/specs/2026-11-16-three-tier-progressive-disclosure-design.md`, `docs/superpowers/plans/2026-11-17-three-tier-progressive-disclosure.md`, `skills/reporig/scripts/audit.mjs`, and `tests/audit.test.mjs` to `checkedFiles` in the prose/secret hygiene test.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/upgrades.test.mjs tests/cli-e2e.test.mjs tests/skill-compliance.test.mjs`
Expected: FAIL (`--write-reference` and `--write-scoped-agents` are unrecognized flags, and `hygiene:progressive-disclosure` is not emitted yet).

- [ ] **Step 3: Implement `cli.mjs apply` extraction flags, `upgrades.mjs` `hygiene:progressive-disclosure`, `skills/reporig/SKILL.md`, and `README.md`**

1. Implement `--write-reference` and `--write-scoped-agents` parsing, symlink-containment validation, greenfield `contextPointers` discovery, `validateAgentsMdPointers` warnings, dry-run/apply JSON outputs, and snapshot/restore rollback in `skills/reporig/scripts/cli.mjs` per Spec Section 5.4.1 (also rejecting `SELF_SKILL_NAMES` in `--prune-skills`).
2. Add `hygiene:progressive-disclosure` to `detectLiveSignals` and `collectBaselineEvaluatedIds` in `skills/reporig/scripts/upgrades.mjs` per Spec Section 5.4.3.
3. Update `skills/reporig/SKILL.md` and `README.md` per Spec Sections 5.3.2, 5.4.2, and 5.4.3 (maintaining strict neutrality and zero em dashes or spaced hyphens).

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (`0` failures across every unit, integration, audit, pack, linear-cli, E2E, and compliance test suite).

- [ ] **Step 5: Commit plan and Task 4**

```bash
git -C .worktrees/tj-1960 add docs/superpowers/plans/2026-11-17-three-tier-progressive-disclosure.md skills/reporig/scripts/cli.mjs skills/reporig/scripts/upgrades.mjs skills/reporig/SKILL.md README.md tests/upgrades.test.mjs tests/cli-e2e.test.mjs tests/skill-compliance.test.mjs
git -C .worktrees/tj-1960 commit -m "feat(cli): add atomic tier-2/3 extraction flags and progressive disclosure upgrades (TJ-1960)"
```
