# Hide `reporig`-Managed Vendored Skills from `npx skills` Discovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically mark all `reporig`-managed vendored skills in `.agents/skills/` with `metadata.internal: true` so `npx skills add` ignores them when a repository also publishes skills, surface existing unmarked vendored skills during `/reporig update`, and dogfood the change on `timothyjordan/reporig`.

**Architecture:** Add zero-dependency YAML frontmatter helpers and a managed-skill backfill helper in `skills-manager.mjs`, stamp destination `SKILL.md` files on pack install, pack update, self-vendoring, and `cli.mjs apply` (with dry-run preview, copy-mirror refresh, and rollback), emit a dedicated `drift:internal-vendored-skills` veto item in `upgrades.mjs`, and refresh/verify `timothyjordan/reporig` itself.

**Tech Stack:** Node.js 20+ native ESM (`"type": "module"`), `node:test`, zero external runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-11-hide-vendored-skills-design.md`

## Global Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM only.
- No `schemaVersion` bump or `.agents/reporig.json` schema changes.
- Never mutate published skills outside `.agents/skills/` (such as `skills/reporig/SKILL.md` or `skills/reporig-audit/SKILL.md`) or unmanaged custom skills inside `.agents/skills/`.
- Never mutate files during `apply --dry-run`, `check-upgrades`, or `ack-upgrades`; roll back stamped `SKILL.md` files if `cli.mjs apply` throws before completion.
- Preserve `release-please` markers in `.agents/skills/reporig/SKILL.md`.
- Plain, direct English in docs, comments, and output; zero em dashes or spaced hyphens as sentence punctuation.
- Full test suite (`npm test`) must pass before every commit.

## Review Focus

- Existing `metadata:` blocks and flow mappings (`metadata:\n  version: "4.0.0"`, `metadata: { version: "1.0.0" }`, `metadata: {}`, `metadata: null`, `metadata:\n  internal: false`): `ensureMetadataInternal` must merge cleanly into valid YAML without duplicating the `metadata` key or losing sibling keys.
- Indented multiline block scalars (`description: |` or `description: >-`) whose body lines contain `metadata:` or `internal: true`: `hasMetadataInternal` and `ensureMetadataInternal` must only match top-level column-0 `metadata:` keys and must not corrupt the description scalar.
- `.claude/skills` copy-mirror fallback (`.reporig-mirror` directory when symlinks are unavailable): stamping vendored skills during `cli.mjs apply --skip-skills` must run before `syncClaudeSkillsBridge` so the mirrored copy in `.claude/skills/` receives `metadata.internal: true` too.
- Rollback on failure during `cli.mjs apply`: if writing `.agents/reporig.json` or another apply step throws after `markManagedSkillsInternal` stamps files in place, `restorePreApplySnapshot` must restore every stamped `SKILL.md` to its exact original contents.
- Symlinked or path-escaping entries in `.agents/skills/`: `listUnmarkedManagedSkills` and `markManagedSkillsInternal` must refuse unsafe skill names and skip symlinks whose real target escapes `.agents/skills/`.

---

### Task 1: Add Frontmatter Helpers and Vendored Stamping in `skills-manager.mjs`

**Files:**
- Modify: `skills/reporig/scripts/skills-manager.mjs:309-362,865-895,1027-1088,2006-2056`
- Test: `tests/skills-manager.test.mjs`

**Interfaces:**
- Produces:
  - `hasMetadataInternal(markdown: string): boolean`
  - `ensureMetadataInternal(markdown: string): string`
  - `listUnmarkedManagedSkills(cwd: string, config: object): string[]`
  - `markManagedSkillsInternal({ cwd: string, config: object, dryRun?: boolean }): { markedDirs: string[], snapshots: Map<string, string> }`
  - `installDiscoveredSkill`, `vendorSelfSkillDirectory`, and `cloneAndVendorSelfFromRemote` stamping destination `SKILL.md` files in `.agents/skills/` with `metadata.internal: true` without mutating source directories.

- [ ] **Step 1: Write failing unit tests in `tests/skills-manager.test.mjs`**

Add tests asserting:
- `hasMetadataInternal` returns `true` for block `metadata:\n  internal: true`, `"true"`, `'true'`, `"1"`, `'1'`, and flow `metadata: { internal: true }` or `metadata: { version: "1.0.0", internal: "true" }`; returns `false` for missing `metadata`, `metadata:\n  internal: false`, top-level `internal: true`, or `internal: true` inside a `description: |` / `>-` multiline scalar or markdown body.
- `ensureMetadataInternal` appends `metadata:\n  internal: true` when no `metadata:` exists; merges `internal: true` into an existing block `metadata:` preserving `version: "4.0.0"` and existing indentation; updates `metadata:\n  internal: false` to `true`; merges into inline `metadata: {}` and `metadata: { version: "1.0.0" }`; expands `metadata:` / `metadata: null` / `metadata: ~`; preserves BOM (`\uFEFF`) and CRLF (`\r\n`); returns frontmatter-less markdown unchanged; ignores indented `metadata:` inside `description: >-`; and is idempotent when called twice.
- `syncSkillPacks` stamps `metadata.internal: true` on installed pack skills (including root-`SKILL.md` and collision-prefixed packs) and self-vendored `.agents/skills/reporig/SKILL.md` and `.agents/skills/reporig-audit/SKILL.md`, while leaving source `selfSkillDir/SKILL.md` and unmanaged custom skills in `.agents/skills/` untouched.
- `updateInstalledPacks` stamps refreshed pack skills and remotely cloned self-vendored `reporig` / `reporig-audit` copies.
- `listUnmarkedManagedSkills` and `markManagedSkillsInternal` detect only `reporig`-managed skills (`config.skills.packs[].installedDirs` + existing `SELF_SKILL_NAMES` in `.agents/skills/`), ignore unmanaged custom skills, skip symlinks whose target escapes `.agents/skills/`, never modify files when `dryRun: true`, and return accurate `markedDirs` and original-content `snapshots` when `dryRun: false`.

- [ ] **Step 2: Run targeted test to verify it fails**

Run: `node --test tests/skills-manager.test.mjs`
Expected: FAIL because `hasMetadataInternal`, `ensureMetadataInternal`, `listUnmarkedManagedSkills`, and `markManagedSkillsInternal` are not exported yet.

- [ ] **Step 3: Implement frontmatter helpers and stamping in `skills/reporig/scripts/skills-manager.mjs`**

- Implement `hasMetadataInternal(markdown)` and `ensureMetadataInternal(markdown)` near `parseFrontmatterName` / `rewriteFrontmatterName`:
  - Match frontmatter fence `/^(\uFEFF?---(\r?\n))([\s\S]*?)(\r?\n---(?:\r?\n|$))/` to preserve BOM and newline style (`\r\n` vs `\n`).
  - Scan frontmatter lines tracking top-level column-0 keys (skipping indented lines belonging to block scalars or nested mappings) so only a true top-level `metadata:` key is matched.
  - Support block mappings, inline `{ ... }` flow mappings, and empty/null `metadata:` values, matching `skills`'s truthy values (`true`, `"true"`, `'true'`, `"1"`, `'1'`).
- Add a small helper `stampSkillMdInternal(skillDir)` that reads `path.join(skillDir, 'SKILL.md')` if it is a regular contained file and writes `ensureMetadataInternal(raw)` when changed.
- Call `stampSkillMdInternal` on destination directories in `installDiscoveredSkill`, `vendorSelfSkillDirectory` (for `reporig` and sibling `SELF_SKILL_NAMES`, guarding `alreadyInPlace` so source `skills/` outside `.agents/skills/` is never touched), and `cloneAndVendorSelfFromRemote`.
- Implement `collectManagedSkillDirsOnDisk(cwd, config)` combining safe `installedDirs` from `config.skills.packs` and existing `SELF_SKILL_NAMES` in `.agents/skills/`, verifying realpath containment inside `.agents/skills/`.
- Implement and export `listUnmarkedManagedSkills(cwd, config)` and `markManagedSkillsInternal({ cwd, config, dryRun = false })`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/skills-manager.test.mjs`
Expected: PASS (all existing and new tests green, including prose hygiene test).

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/skills-manager.mjs tests/skills-manager.test.mjs
git commit -m "feat(skills): stamp metadata.internal on reporig-managed vendored skills (TJ-2245)"
```

---

### Task 2: Wire `cli.mjs apply` and `upgrades.mjs` Drift Detection for `/reporig update`

**Files:**
- Modify: `skills/reporig/scripts/cli.mjs:46-53,930-1166,1330-1615`
- Modify: `skills/reporig/scripts/upgrades.mjs:1-25,435-445,885-907,1065-1100`
- Test: `tests/upgrades.test.mjs`, `tests/cli-e2e.test.mjs`

**Interfaces:**
- Consumes: `listUnmarkedManagedSkills(cwd, config)` and `markManagedSkillsInternal({ cwd, config, dryRun })` from Task 1.
- Produces:
  - `cli.mjs apply --dry-run`: JSON payload includes `skills.wouldMarkInternalDirs: string[]` with zero file mutations.
  - `cli.mjs apply` (full and `--skip-skills`): calls `markManagedSkillsInternal({ cwd, config, dryRun: false })` before `syncClaudeSkillsBridge`, captures `snapshots` for `restorePreApplySnapshot` rollback on failure, and includes `skills.markedInternalDirs: string[]` in JSON output.
  - `upgrades.mjs` (`evaluateRepoUpgrades`): adds veto item `drift:internal-vendored-skills` (`kind: 'veto'`, `category: 'drift'`, `introducedIn: 'unreleased'`, `title: 'Hide vendored skills from npx skills discovery'`, `changesConfig: false`, `requiresApply: true`, `requiresSkillSync: false`, `trackInEvaluated: false`, `externalAction: null`, `unmarkedSkillDirs: string[]`) when `listUnmarkedManagedSkills(cwd, config)` is non-empty.
  - `upgrades.mjs` (`draftUpgradedConfig`): sets `requiresApply = true` (without forcing `requiresSkillSync = true`) when `'drift:internal-vendored-skills'` is accepted.

- [ ] **Step 1: Write failing tests in `tests/upgrades.test.mjs` and `tests/cli-e2e.test.mjs`**

In `tests/upgrades.test.mjs`, add tests asserting:
- `evaluateRepoUpgrades` emits `drift:internal-vendored-skills` with `unmarkedSkillDirs`, `requiresApply: true`, `requiresSkillSync: false`, `trackInEvaluated: false`, and excludes it from `pendingEvaluatedIds` when managed vendored skills lack `metadata.internal: true`, while ignoring unmanaged custom skills.
- `evaluateRepoUpgrades` omits `drift:internal-vendored-skills` once all managed vendored skills set `metadata.internal: true`.
- `draftUpgradedConfig` accepting `drift:internal-vendored-skills` returns `requiresApply: true` and `requiresSkillSync: false` without mutating `skills.packs`; vetoing all items (`accept: 'none'`) returns `requiresApply: false`.

In `tests/cli-e2e.test.mjs`, add tests asserting:
- Existing rigged repo with unmarked vendored skills (including a skill with existing `metadata.version`, a self-vendored `reporig`, and an unmanaged custom skill): `check-upgrades` surfaces `drift:internal-vendored-skills`; `draft-upgrades --out <draft>` reports `requiresApply: true, requiresSkillSync: false`; `apply --dry-run` reports `skills.wouldMarkInternalDirs` without modifying disk; `apply --skip-skills` stamps managed skills (and updates a `.claude/skills` copy mirror when present), leaves the unmanaged custom skill untouched, reports `skills.markedInternalDirs`, and follow-up `check-upgrades` returns `hasRecommendations: false`.
- `ack-upgrades` when `drift:internal-vendored-skills` is pending leaves vendored `SKILL.md` files untouched and does not record `drift:internal-vendored-skills` in `evaluatedUpgrades`.
- Rollback test: if `apply --skip-skills` fails after stamping (for example when `.agents/reporig.json` is an unwritable directory), original vendored `SKILL.md` contents are restored byte-for-byte.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/upgrades.test.mjs tests/cli-e2e.test.mjs`
Expected: FAIL on the new `drift:internal-vendored-skills`, `wouldMarkInternalDirs`, `markedInternalDirs`, and rollback assertions.

- [ ] **Step 3: Implement `cli.mjs` and `upgrades.mjs` changes**

In `skills/reporig/scripts/upgrades.mjs`:
- Import `listUnmarkedManagedSkills` from `./skills-manager.mjs`.
- Add `detectUnmarkedVendoredSkills(cwd, config)` returning `null` if `!cwd` or `unmarkedSkillDirs.length === 0`, otherwise returning the `drift:internal-vendored-skills` veto object (including up to 5 sample names in `rationale`).
- Call `detectUnmarkedVendoredSkills(cwd, config)` in `evaluateRepoUpgrades` alongside `detectManagedFilesDrift(cwd, config)` and push to `vetoItems` when non-null.
- In `draftUpgradedConfig`, treat `item.id === 'drift:internal-vendored-skills'` alongside `item.id === 'drift:managed-files'` by setting `requiresApply = true`.

In `skills/reporig/scripts/cli.mjs`:
- Import `listUnmarkedManagedSkills` and `markManagedSkillsInternal` from `./skills-manager.mjs`.
- In `handleApply`:
  - Compute `wouldMarkInternalDirs = listUnmarkedManagedSkills(cwd, config)` for `--dry-run` and include it under `skills.wouldMarkInternalDirs`.
  - Add `stampedSkillSnapshots: new Map()` to `preApplySnapshot` and restore each `[filePath, prevContent]` in `restorePreApplySnapshot` when `mutationFlags.vendoredSkillsStamped` is true.
  - In the `skipSkills` branch (both with and without `migrateClaudeSkills`/`pruneSkills`), call `markManagedSkillsInternal({ cwd, config, dryRun: false })` BEFORE `syncClaudeSkillsBridge`, store its `snapshots` in `preApplySnapshot.stampedSkillSnapshots`, set `mutationFlags.vendoredSkillsStamped = true` when `markedDirs.length > 0`, and attach `markedInternalDirs` to `skillsSummary`.
  - In the full (non-`skipSkills`) branch, run `markManagedSkillsInternal({ cwd, config: { ...config, skills: { ...config.skills, packs: syncResult.packs } }, dryRun: false })` if needed or report `markedInternalDirs` cleanly (newly cloned/self-vendored skills are already stamped by `syncSkillPacks`, and calling `markManagedSkillsInternal` catches any already-present managed skills without extra writes).

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/upgrades.test.mjs tests/cli-e2e.test.mjs`
Expected: PASS (all existing and new tests green, including prose hygiene tests).

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/cli.mjs skills/reporig/scripts/upgrades.mjs tests/upgrades.test.mjs tests/cli-e2e.test.mjs
git commit -m "feat(cli,upgrades): backfill metadata.internal on apply and detect drift in check-upgrades (TJ-2245)"
```

---

### Task 3: Document Behavior, Dogfood on `timothyjordan/reporig`, and Verify with `npx skills`

**Files:**
- Modify: `skills/reporig/SKILL.md`
- Modify: `README.md`
- Modify: `tests/skill-compliance.test.mjs`
- Regenerate via CLI (do not hand-edit): `.agents/skills/reporig/**`, `.agents/skills/reporig-audit/**`, `.agents/skills/*/SKILL.md`

**Interfaces:**
- Consumes: Task 1 and Task 2 CLI commands (`update-skills`, `apply --skip-skills`, `check-upgrades`) and `hasMetadataInternal`.
- Produces:
  - Concise documentation in `skills/reporig/SKILL.md` and `README.md` noting that `reporig` marks vendored skills in `.agents/skills/` with `metadata.internal: true` so `npx skills add` ignores them when the repo also publishes skills.
  - Dogfooded `.agents/skills/` in `timothyjordan/reporig` with all 30 vendored skills stamped (`metadata.internal: true`) while `skills/reporig/SKILL.md` and `skills/reporig-audit/SKILL.md` remain public.
  - Compliance test assertions in `tests/skill-compliance.test.mjs`.

- [ ] **Step 1: Update `skills/reporig/SKILL.md` and `README.md` concisely**

- In `skills/reporig/SKILL.md` (Update Mode Step 3 and Core Rules / Setup summary), note that `apply` (including `--skip-skills`) and `update-skills` stamp `metadata.internal: true` on `reporig`-managed vendored skills in `.agents/skills/` so `npx skills add` ignores them if the repository publishes skills.
- In `README.md`, add one concise sentence under `Why reporig` (or `apply` CLI reference) noting that vendored skills in `.agents/skills/` are marked `metadata.internal: true` so `npx skills add` only discovers a repo's own published skills.
- Check prose hygiene: zero em dashes, zero spaced hyphens.

- [ ] **Step 2: Add failing dogfood compliance test in `tests/skill-compliance.test.mjs`**

Import `hasMetadataInternal` from `../skills/reporig/scripts/skills-manager.mjs` and assert in the dogfood compliance test:
- `hasMetadataInternal(fs.readFileSync(SKILL_MD_PATH, 'utf8')) === false` (published `skills/reporig/SKILL.md` stays public).
- `hasMetadataInternal(fs.readFileSync(AUDIT_SKILL_MD_PATH, 'utf8')) === false` (published `skills/reporig-audit/SKILL.md` stays public).
- Every `reporig`-managed vendored skill in `.agents/skills/` (all `cfg.skills.packs[].installedDirs` plus `reporig` and `reporig-audit`) has `hasMetadataInternal(...) === true`.
- `release-please` markers in `.agents/skills/reporig/SKILL.md` remain intact.

- [ ] **Step 3: Run compliance test to verify it fails before dogfooding**

Run: `node --test tests/skill-compliance.test.mjs`
Expected: FAIL because `.agents/skills/*` in this repo are not stamped yet (and `dogfoodEval.hasRecommendations` is `true` due to `drift:internal-vendored-skills`).

- [ ] **Step 4: Dogfood on `timothyjordan/reporig` using the deterministic CLI**

Run:
1. `node skills/reporig/scripts/cli.mjs update-skills --cwd . --packs timothyjordan/reporig --self-url none` (refreshes `.agents/skills/reporig` and `.agents/skills/reporig-audit` from local `skills/` and stamps them).
2. `node skills/reporig/scripts/cli.mjs apply --cwd . --skip-skills` (stamps all remaining 28 vendored pack skills in `.agents/skills/` in place).
3. `node skills/reporig/scripts/cli.mjs check-upgrades --cwd .` (confirm `hasRecommendations: false`).

- [ ] **Step 5: Verify with `skills` CLI and full `npm test` suite**

Run:
- `node /Users/timothyjordan/.npm/_npx/ac0ed6aa23b37c1e/node_modules/skills/bin/cli.mjs add . --list` (or `npx skills add . --list`)
  Expected: `Found 2 skills` (`reporig` and `reporig-audit` only; zero vendored skills listed).
- `npm test`
  Expected: PASS (100% of test suites green, zero failures).

- [ ] **Step 6: Commit**

```bash
git add skills/reporig/SKILL.md README.md tests/skill-compliance.test.mjs .agents/
git commit -m "docs,chore: document and dogfood metadata.internal on vendored skills (TJ-2245)"
```
