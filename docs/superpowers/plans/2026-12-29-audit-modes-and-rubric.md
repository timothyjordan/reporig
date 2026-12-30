# Reporig Audit Modes, State-of-the-Art Rubric, and Weekly Freshness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `/reporig audit` and `/reporig-audit` into an interactive front door with Slim one-shot refactor (`cli.mjs apply-audit`), Audit-Managed ongoing updates (`managementMode: "audit"` with self-vendored `reporig` and `reporig-audit`), a versioned state-of-the-art rubric (`audit-rubric.md`), and weekly rubric freshness checks in `timothyjordan/reporig-internal`.

**Architecture:** Extend `skills/reporig/scripts/schema.mjs`, `audit.mjs`, `upgrades.mjs`, `inspect.mjs`, `profiles.mjs`, and `cli.mjs` with a bundled versioned rubric (`skills/reporig/references/audit-rubric.md`), a dedicated unmanaged `apply-audit` subcommand, and first-class `managementMode: "audit"` support in `preset`, `apply`, `check-upgrades`, `draft-upgrades`, and `ack-upgrades`. Update `skills/reporig/SKILL.md` and `skills/reporig-audit/SKILL.md` to share the 4-way post-audit menu, and extend `timothyjordan/reporig-internal/scripts/probe.mjs` and `RUNBOOK.md` Track 3 to monitor rubric drift weekly.

**Tech Stack:** Node.js 20+ native ESM (`"type": "module"`), `node:test` + `node:assert/strict`, `git` CLI, zero external npm runtime dependencies.

**Spec:** [`docs/superpowers/specs/2026-12-29-audit-modes-and-rubric-design.md`](../specs/2026-12-29-audit-modes-and-rubric-design.md)

## Global Constraints

- Zero external npm runtime dependencies in both `timothyjordan/reporig` and `timothyjordan/reporig-internal` (Node.js 20+ native ESM and `git` CLI only).
- Single-sourced engine and rubric: `skills/reporig/references/audit-rubric.md` lives inside `skills/reporig/` (never duplicated under `skills/reporig-audit/`), distributed automatically via `package.json` `"files": ["skills", ...]` and self-vendoring.
- Backward compatibility: existing `.agents/reporig.json` files without `managementMode` or `audit` remain 100% valid (`managementMode: "full"`, `audit: null`) and do not unexpectedly fire `rubric-update`.
- Zero secrets in tracked files: never store API keys, tokens, or `.env` values in `.agents/reporig.json`, `AGENTS.md`, or reference files.
- Writing style: plain, direct English with zero em dashes or spaced hyphens as sentence punctuation in docs, playbooks, rubric prose, and commit messages.
- Repo governance: `timothyjordan/reporig` changes commit atomically on feature branch `feat/audit-modes-and-rubric` (verified by `npm test`); companion `timothyjordan/reporig-internal` changes follow `reporig-internal/AGENTS.md` (verified by `npm test` in `reporig-internal`).

## Review Focus

1. **Stale command false positives on placeholders or non-Node repos:** `AGENTS.md` mentioning `npm run <script>`, code examples with placeholders, or Python/Go/Rust repos without `package.json` must not emit `stale-documented-commands` (pinned in Task 3).
2. **Reporig fence guards in unmanaged and audit-managed writes:** `apply-audit --agents-md` and `apply --agents-md` (in `"audit"` mode) must reject scratch files containing `<!-- reporig:start -->` or `<!-- reporig:end -->`, and omitting `--agents-md` on an already-fenced `AGENTS.md` in `"audit"` mode must preserve the file and warn without silently stripping the fence (pinned in Tasks 5 and 6).
3. **Missing or malformed `audit-rubric.md`:** Both `loadAuditRubricMeta` in `reporig` and `parseAuditRubric`/`probeAuditRubric` in `reporig-internal` must return structured error/fallback metadata instead of throwing unhandled exceptions (pinned in Tasks 1 and 8).
4. **Dry-run and rollback isolation in `apply-audit`:** `apply-audit --dry-run` must mutate zero files, a mid-flight failure must restore prior file contents, and `apply-audit` must never create `.agents/reporig.json` or `.agents/skills/reporig` (pinned in Task 5).
5. **Upgrading Option 2 (`managementMode: "audit"`) to Option 3 (`managementMode: "full"`):** Applying a `"full"` config over an existing `"audit"` repo must splice the managed fence cleanly around existing `AGENTS.md` content, retain `audit.rubricVersion` and `acknowledgedFindings`, and install selected third-party packs alongside self-vendored `reporig` and `reporig-audit` (pinned in Task 6).

---

## File Structure Map

| Repo | File | Responsibility |
|---|---|---|
| `reporig` | `skills/reporig/references/audit-rubric.md` (Create) | Versioned state-of-the-art rubric (`core` + `advisory` rules, per-rule `Meta:` with `updated=YYYY-MM-DD`, `## Changelog`). |
| `reporig` | `skills/reporig/scripts/rubric.mjs` (Create) | Zero-dependency parser for `audit-rubric.md` (`DEFAULT_AUDIT_RUBRIC_PATH`, `parseAuditRubricMarkdown`, `loadAuditRubricMeta`, `getRubricChangedRuleIds`), shared cleanly by `schema.mjs`, `audit.mjs`, and `upgrades.mjs` without circular imports. |
| `reporig` | `skills/reporig/scripts/audit.mjs` (Modify) | Re-export rubric parser helpers, remove `agents-md-unfenced`, add `stale-documented-commands`, `missing-secrets-gitignore`, `advisories[]`, `acknowledged` annotation, audit-mode OSS notices, and shared `hasSecretsGitignoreHygiene` / `computeGitignoreUpdate` helper. |
| `reporig` | `skills/reporig/scripts/schema.mjs` (Modify) | Add `managementMode: "full" \| "audit"` and `audit` schema validation/normalization, `buildAuditConfig()`, and `audit` stamping in `buildConfigFromPreset()`. |
| `reporig` | `skills/reporig/scripts/inspect.mjs` (Modify) | Expose top-level `managementMode` in `inspectRepo()`. |
| `reporig` | `skills/reporig/scripts/profiles.mjs` (Modify) | Reject `managementMode === "audit"` in `saveNamedProfile()`. |
| `reporig` | `skills/reporig/scripts/upgrades.mjs` (Modify) | Add `rubric-update:<version>` with `changedRuleIds`, audit-mode filtering, `missing-secrets-gitignore`, audit-mode OSS notice & non-mutating self-license conflict advisories, and `ackFindings` in `draftUpgradedConfig()`. |
| `reporig` | `skills/reporig/scripts/cli.mjs` (Modify) | Add `apply-audit` subcommand, `preset --mode audit`, `apply` support for `"audit"` mode + `--agents-md`, and `--ack-findings` on `draft-upgrades` / `ack-upgrades`. |
| `reporig` | `skills/reporig/SKILL.md`, `skills/reporig-audit/SKILL.md`, `README.md`, `.agents/references/architecture.md` (Modify) | Shared 4-way post-audit menu, brownfield front door, Audit-Managed Update Mode, gated-mutation contract for `/reporig-audit`, docs sync. |
| `reporig` | `tests/audit.test.mjs`, `tests/schema.test.mjs`, `tests/inspect.test.mjs`, `tests/profiles.test.mjs`, `tests/upgrades.test.mjs`, `tests/pack.test.mjs`, `tests/skills-manager.test.mjs`, `tests/skill-compliance.test.mjs`, `tests/audit-modes.test.mjs` (Create/Modify) | Unit, packaging, compliance, and E2E CLI tests for every contract and Review Focus item. |
| `reporig-internal` | `scripts/probe.mjs`, `RUNBOOK.md`, `prompts/weekly-research.md`, `tests/probe.test.mjs` (Modify) | Parse `audit-rubric.md` in weekly probe, track `rubricSnapshot` in ledger, expand Track 3 for Copilot + agentic coding research. |

---

### Task 1: Bundled State-of-the-Art Audit Rubric and Parser

**Files:**
- Create: `skills/reporig/references/audit-rubric.md`
- Create: `skills/reporig/scripts/rubric.mjs`
- Modify: `skills/reporig/scripts/audit.mjs`
- Test: `tests/audit.test.mjs`, `tests/pack.test.mjs`, `tests/skills-manager.test.mjs`

**Interfaces:**
- Produces (exported from `skills/reporig/scripts/rubric.mjs` and re-exported from `skills/reporig/scripts/audit.mjs`):
  - `DEFAULT_AUDIT_RUBRIC_PATH`: absolute path to `skills/reporig/references/audit-rubric.md`.
  - `parseAuditRubricMarkdown(markdown: string) -> { ok: boolean, version: string | null, lastReviewed: string | null, harnesses: string[], rules: Array<{ id: string, category: 'core' | 'advisory', scope: string, detection: string, updated: string }>, coreRuleIds: string[], advisoryRuleIds: string[], error: string | null }`
  - `loadAuditRubricMeta(rubricPath?: string) -> { ok: boolean, path: string, version: string | null, lastReviewed: string | null, harnesses: string[], rules: Array<{ id: string, category: 'core' | 'advisory', scope: string, detection: string, updated: string }>, coreRuleIds: string[], advisoryRuleIds: string[], error: string | null }`
  - `getRubricChangedRuleIds(rubricMeta, previousVersion: string | null) -> string[]`

- [ ] **Step 1: Write failing tests for rubric parsing, changed-rule diffing, packaging, and self-vendoring**

In `tests/audit.test.mjs`, add tests asserting:
- `loadAuditRubricMeta()` returns `ok: true`, `version: '2026-12-29'`, `lastReviewed: '2026-12-29'`, `harnesses` containing all 6 harnesses (`antigravity`, `claude-code`, `codex`, `cursor`, `gemini-cli`, `github-copilot`), `coreRuleIds` containing all 14 core rule IDs from Spec Section 5.5, and `advisoryRuleIds` containing all 5 advisory rule IDs (`exec-verification-loop`, `exec-spec-before-code`, `exec-spec-verification-oracle`, `exec-autonomy-tiers`, `exec-context-and-review-isolation`).
- `getRubricChangedRuleIds(meta, '2026-12-01')` returns all rules with `updated > '2026-12-01'`; `getRubricChangedRuleIds(meta, '2026-12-29')` returns `[]`; `getRubricChangedRuleIds(meta, null)` returns all rule IDs sorted.
- `loadAuditRubricMeta('/nonexistent/rubric.md')` and `parseAuditRubricMarkdown('no frontmatter')` return `{ ok: false, version: null, rules: [], coreRuleIds: [], advisoryRuleIds: [], error: <non-empty string> }` without throwing (Review Focus #3).

In `tests/pack.test.mjs`, add `'skills/reporig/references/audit-rubric.md'` and `'skills/reporig/scripts/rubric.mjs'` to `requiredPaths`.
In `tests/skills-manager.test.mjs`, assert self-vendoring copies `.agents/skills/reporig/references/audit-rubric.md`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/audit.test.mjs tests/pack.test.mjs`
Expected: FAIL (`loadAuditRubricMeta` not exported, `skills/reporig/references/audit-rubric.md` missing).

- [ ] **Step 3: Create `skills/reporig/references/audit-rubric.md`**

Author the bundled rubric with:
- YAML frontmatter: `rubricVersion: "2026-12-29"`, `lastReviewed: "2026-12-29"`, and `harnesses` list (`antigravity`, `claude-code`, `codex`, `cursor`, `gemini-cli`, `github-copilot`).
- Neutral Core rules (`### [<id>]` + `Meta: category=core | scope=<...> | detection=<...> | updated=2026-12-29`), check criteria, recommended fix, and official source links for all 14 core rules in Spec Section 5.5 (plus OSS licensing coverage).
- Agentic Execution Advisories (`### [<id>]` + `Meta: category=advisory | scope=execution | detection=<...> | updated=2026-12-29`) for all 5 advisory rules in Spec Section 5.5.
- `## Changelog` with `### 2026-12-29` summarizing the initial rubric release.
- Verify zero em dashes and zero non-bullet spaced hyphens.

- [ ] **Step 4: Implement `skills/reporig/scripts/rubric.mjs` and re-export from `skills/reporig/scripts/audit.mjs`**

Resolve `DEFAULT_AUDIT_RUBRIC_PATH` via `fileURLToPath(new URL('../references/audit-rubric.md', import.meta.url))`. Parse YAML frontmatter without external dependencies (supporting inline or block YAML list for `harnesses`), parse each `### [rule-id]` followed by its `Meta:` line (`category`, `scope`, `detection`, `updated`), deduplicate and sort `coreRuleIds` and `advisoryRuleIds`, and return `{ ok: false, ..., error }` on missing file or malformed frontmatter. Re-export all four symbols from `skills/reporig/scripts/audit.mjs`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/audit.test.mjs tests/pack.test.mjs tests/skills-manager.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit Task 1**

```bash
git add skills/reporig/references/audit-rubric.md skills/reporig/scripts/rubric.mjs skills/reporig/scripts/audit.mjs tests/audit.test.mjs tests/pack.test.mjs tests/skills-manager.test.mjs
git commit -m "feat(audit): add bundled versioned audit-rubric.md and parser"
```

---

### Task 2: Schema Extensions (`managementMode`, `audit`), `inspect.mjs`, and `profiles.mjs`

**Files:**
- Modify: `skills/reporig/scripts/schema.mjs`
- Modify: `skills/reporig/scripts/inspect.mjs`
- Modify: `skills/reporig/scripts/profiles.mjs`
- Test: `tests/schema.test.mjs`, `tests/inspect.test.mjs`, `tests/profiles.test.mjs`

**Interfaces:**
- Consumes: `loadAuditRubricMeta` from `./rubric.mjs` (Task 1).
- Produces:
  - `MANAGEMENT_MODES = ['full', 'audit']` exported from `skills/reporig/scripts/schema.mjs`.
  - `buildAuditConfig(partialOverrides?: object) -> NormalizedAuditConfig` exported from `skills/reporig/scripts/schema.mjs` (returns valid `managementMode: 'audit'` config with `sdlc: null`, `providers: null`, `skills: { packs: [], spinePrecedence: null, thirdPartyNotices }`, `audit: { rubricVersion, lastAuditedAt: null, acknowledgedFindings: [] }`).
  - `buildConfigFromPreset(presetId, partialOverrides?)` now includes `managementMode: 'full'` and stamps `audit: { rubricVersion: currentRubricVersion, lastAuditedAt: null, acknowledgedFindings: [] }` unless explicitly overridden.
  - `validateConfig(raw)` normalizes omitted `managementMode` to `'full'` and omitted `audit` to `null`; in `'audit'` mode requires `sdlc === null`, `providers === null`, `skills.packs.length === 0`, `skills.spinePrecedence === null`, and permits empty/nullable `project.description`.
  - `inspectRepo(cwd)` returns top-level `managementMode: 'full' | 'audit' | null`.
  - `saveNamedProfile(...)` throws `ProfileError` when `config.managementMode === 'audit'`.

- [ ] **Step 1: Write failing tests in `tests/schema.test.mjs`, `tests/inspect.test.mjs`, and `tests/profiles.test.mjs`**

Add tests asserting:
- Legacy config without `managementMode` or `audit` validates with `value.managementMode === 'full'` and `value.audit === null`.
- `buildConfigFromPreset('adversarial-zero-trust')` produces `managementMode: 'full'` and `audit.rubricVersion === loadAuditRubricMeta().version`.
- `buildAuditConfig({ project: { name: 'demo' } })` validates cleanly with `managementMode: 'audit'`, `sdlc: null`, `providers: null`, `skills.packs: []`, `project.description: ''`, and `audit.rubricVersion` populated.
- `validateConfig` rejects `managementMode: 'audit'` when `skills.packs` is non-empty, `sdlc` is non-null, `providers` is non-null, or `audit.acknowledgedFindings` contains non-kebab-case entries; normalizes valid `acknowledgedFindings` deduplicated and sorted.
- `inspectRepo(dir)` returns `managementMode: 'audit'` on an audit-managed repo, `'full'` on a full repo, and `null` on an unrigged repo.
- `saveNamedProfile` rejects a `managementMode: 'audit'` config with a clear `ProfileError`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/schema.test.mjs tests/inspect.test.mjs tests/profiles.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement schema, inspect, and profiles updates**

- Update `skills/reporig/scripts/schema.mjs`: import `loadAuditRubricMeta` from `./rubric.mjs`, validate `managementMode` (`'full' | 'audit'`, default `'full'`) and `audit` (`null` or `{ rubricVersion, lastAuditedAt, acknowledgedFindings }`), branch `sdlc`, `providers`, `project.description`, and `skills.packs` validation on `managementMode`, implement `buildAuditConfig`, and stamp `audit` in `buildConfigFromPreset`.
- Update `skills/reporig/scripts/inspect.mjs` to return `managementMode: currentConfig ? currentConfig.managementMode : null`.
- Update `skills/reporig/scripts/profiles.mjs` in `saveNamedProfile` and `matchSavedProfiles` to reject/skip `managementMode === 'audit'` cleanly.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/schema.test.mjs tests/inspect.test.mjs tests/profiles.test.mjs tests/pack.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit Task 2**

```bash
git add skills/reporig/scripts/schema.mjs skills/reporig/scripts/inspect.mjs skills/reporig/scripts/profiles.mjs tests/schema.test.mjs tests/inspect.test.mjs tests/profiles.test.mjs
git commit -m "feat(schema): add managementMode audit config, rubric metadata, and inspect/profile handling"
```

---

### Task 3: Enhanced `auditRepo(cwd)` (Core Rules, Advisories, Acknowledged Findings, Audit-Mode Notices)

**Files:**
- Modify: `skills/reporig/scripts/audit.mjs`
- Test: `tests/audit.test.mjs`

**Interfaces:**
- Consumes: `loadAuditRubricMeta` from `./rubric.mjs` (Task 1), `findCaseInsensitiveRootFile` from `./inspect.mjs`.
- Produces (`auditRepo(cwd)` JSON return additions/changes):
  - `rubric`: `{ version, lastReviewed, harnesses, rules, coreRuleIds, advisoryRuleIds }`.
  - `findings[]`: removes `agents-md-unfenced`; adds `stale-documented-commands` (`medium`, tier 1), `missing-secrets-gitignore` (`medium`, tier 1), and triggers `missing-third-party-notices` for OSS `"audit"`-mode repos with `hasSelfSkills`; every finding carries `acknowledged: boolean`.
  - `advisories[]`: top-level array (never changes `status` or `needsProgressiveDisclosureMigration`) containing deterministic opt-in advisories (`exec-verification-loop`, `exec-autonomy-tiers`), each with `{ id, tier, title, detail, recommendation, acknowledged }`.
  - `status`: `'needs-migration'` | `'needs-recommendations'` | `'healthy'`; acknowledged `low`-severity findings do not push `status` to `'needs-recommendations'`, while `high` and `medium` core findings always drive `status`.

- [ ] **Step 1: Write failing tests in `tests/audit.test.mjs`**

Update the existing `agents-md-unfenced` test to assert `agents-md-unfenced` is NOT in `findingIds` (while `tier1.agentsMd.hasReporigFence === false` and `malformed-reporig-fence` is still flagged).
Add tests asserting:
- `auditRepo(dir)` includes `rubric` metadata and `advisories` array.
- `stale-documented-commands`: flags `npm run nonexistent-script` when `package.json` exists without that script, and flags `npm install` when `pnpm-lock.yaml` exists and `pnpm` is not mentioned; does NOT flag placeholder `npm run <script>`, code snippets in non-Node repos without `package.json`, or valid scripts in `package.json` (Review Focus #1).
- `missing-secrets-gitignore`: flags a code repo whose `.gitignore` omits `.env*`, and passes when `.env*` and `!.env.example` are present.
- `advisories[]`: emits `exec-verification-loop` when `package.json` has `test` script but `AGENTS.md` mentions none of the detected commands; emits `exec-autonomy-tiers` when `AGENTS.md` lacks safety/boundary cues; leaves `status === 'healthy'` when only advisories exist.
- `acknowledgedFindings`: annotates matching items with `acknowledged: true` without omitting them; acknowledging a `low` finding (`tier1-over-target`) results in `status: 'healthy'`; acknowledging a `high` or `medium` finding (`broken-context-pointers`, `stale-documented-commands`) still keeps `status: 'needs-migration'` / `'needs-recommendations'`.
- OSS `"audit"`-mode repo with self-vendored `.agents/skills/reporig/SKILL.md` and `thirdPartyNotices: 'none'` emits `missing-third-party-notices`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/audit.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement enhanced checks in `skills/reporig/scripts/audit.mjs`**

- Remove `agents-md-unfenced` from `findings` and `migrationTriggerIds`.
- Implement `detectStaleDocumentedCommands(agentsContent, rootDir)` carefully: strip HTML comments, ignore `<placeholder>` tokens and generic example fences, check `npm run <name>` / `pnpm [run] <name>` / `yarn <name>` / `bun run <name>` against root `package.json` `scripts`, and check single-lockfile package-manager mismatches (`pnpm-lock.yaml`, `yarn.lock`, `bun.lock`/`bun.lockb` vs documented `npm install`/`npm run` without referencing the lockfile manager).
- Check `.env*` gitignore hygiene using a pure non-circular helper (checking `.gitignore` for `.env*` and `!.env.example` when `.gitignore` or a project manifest exists).
- Implement deterministic `exec-verification-loop` and `exec-autonomy-tiers` advisory detectors.
- Annotate `findings` and `advisories` with `acknowledged: ackSet.has(item.id)`, compute `status` ignoring only acknowledged `low` findings and ignoring `advisories[]`.
- Extend `missing-third-party-notices` condition for `managementMode === 'audit'` with `hasSelfSkills`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/audit.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit Task 3**

```bash
git add skills/reporig/scripts/audit.mjs tests/audit.test.mjs
git commit -m "feat(audit): add rubric output, stale command and gitignore checks, advisories, and acknowledgedFindings"
```

---

### Task 4: Audit-Aware Upgrades (`upgrades.mjs`)

**Files:**
- Modify: `skills/reporig/scripts/upgrades.mjs`
- Test: `tests/upgrades.test.mjs`

**Interfaces:**
- Consumes: `loadAuditRubricMeta`, `getRubricChangedRuleIds` from `./rubric.mjs`; `auditRepo` from `./audit.mjs`; `validateConfig` from `./schema.mjs`.
- Produces (in `skills/reporig/scripts/upgrades.mjs`):
  - `evaluateRepoUpgrades({ cwd, config, inspection })`:
    - Emits `rubric-update:<currentVersion>` (with `previousRubricVersion`, `currentRubricVersion`, `changedRuleIds`) when `managementMode === 'audit'` and `config.audit?.rubricVersion !== currentVersion`, OR when `managementMode === 'full'` and `typeof config.audit?.rubricVersion === 'string'` and `config.audit.rubricVersion < currentVersion`.
    - When `managementMode === 'audit'`: filters out full-setup-only advisories (SDLC presets, PR gates, providers, `availableOptionalPacks`, `drift:managed-files` on `AGENTS.md` fence), checks `CLAUDE.md` / `.gitignore` / ESLint / `drift:third-party-notices` / `hygiene:progressive-disclosure`, enables `2026-12-11-third-party-notices` on OSS `"audit"` repos with self-vendored `reporig`, and emits non-mutating `license:incompatible:timothyjordan/reporig` warning advisory (with `externalAction` advising Option 1 Slim refactor or license exception) when host license conflicts with Apache-2.0.
  - `draftUpgradedConfig({ cwd, config, inspection, accept, veto, answers, ackFindings })`: accepts optional `ackFindings: string[]`, merges validated kebab-case IDs into `draft.audit.acknowledgedFindings`, and stamps `draft.audit.rubricVersion = currentVersion` + `draft.audit.lastAuditedAt = nowIso` when `rubric-update:<currentVersion>` is accepted/evaluated or when `managementMode === 'audit'`.

- [ ] **Step 1: Write failing tests in `tests/upgrades.test.mjs`**

Add tests asserting:
- Legacy `"full"` config with `audit: null` does NOT emit `rubric-update:*` (all existing `upgrades.test.mjs` assertions continue passing).
- Newly stamped `"full"` config with `audit.rubricVersion: '2026-01-01'` DOES emit `rubric-update:2026-12-29` with `changedRuleIds` populated; `"full"` config with `audit.rubricVersion: '2026-12-29'` does NOT emit it.
- `"audit"` config with outdated `rubricVersion: '2026-01-01'` emits `rubric-update:2026-12-29` with `changedRuleIds`, filters out `availableOptionalPacks`, SDLC/PR-gate advisories, and fenced `AGENTS.md` drift.
- `"audit"` config on an OSS `MIT` repo with `thirdPartyNotices: 'none'` and self-vendored `reporig` emits `2026-12-11-third-party-notices` questionnaire.
- `"audit"` config on a `GPL-2.0-only` repo emits a non-mutating `license:incompatible:timothyjordan/reporig` advisory with `changesConfig: false` and `externalAction` guidance.
- `draftUpgradedConfig` with `ackFindings: ['exec-autonomy-tiers']` writes `draft.audit.acknowledgedFindings: ['exec-autonomy-tiers']` and stamps `audit.rubricVersion` and `audit.lastAuditedAt`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/upgrades.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement audit-aware upgrade evaluation and draft building in `skills/reporig/scripts/upgrades.mjs`**

- Guard `detectManagedFilesDrift` in `"audit"` mode so it checks only `CLAUDE.md` bridge and `.gitignore` (never `applyAgentsMd` fence or SDLC `.agents/references/*`).
- Add `detectRubricUpdate(config, rubricMeta)` producing `rubric-update:<version>` with `previousRubricVersion`, `currentRubricVersion`, `changedRuleIds`, `changesConfig: true`, `requiresApply: true` (in `"audit"` mode or when accepted), and `trackInEvaluated: false` (tracked directly via `config.audit.rubricVersion`).
- Filter `UPGRADE_ADVISORIES` and `detectLiveSignals` cleanly when `config.managementMode === 'audit'` (skipping `availableOptionalPacks`, SDLC/provider advisories; adding `missing-secrets-gitignore` / audit-mode `2026-12-11-third-party-notices` / non-mutating `license:incompatible:timothyjordan/reporig`).
- Update `draftUpgradedConfig` to support `ackFindings` and stamp `audit.rubricVersion` + `audit.lastAuditedAt`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/upgrades.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit Task 4**

```bash
git add skills/reporig/scripts/upgrades.mjs tests/upgrades.test.mjs
git commit -m "feat(upgrades): add rubric-update diffing, audit-mode filtering, and ackFindings"
```

---

### Task 5: Deterministic Slim Refactor Subcommand (`cli.mjs apply-audit`)

**Files:**
- Modify: `skills/reporig/scripts/cli.mjs`
- Create: `tests/audit-modes.test.mjs`

**Interfaces:**
- Consumes: `auditRepo`, `validateAgentsMdPointers` from `./audit.mjs`; `scanFenceMarkers`, `applyClaudeMd`, budget constants from `./render-agents-md.mjs`; `computeGitignoreUpdate` from `./upgrades.mjs`; `syncClaudeSkillsBridge` / migration helper from `./skills-manager.mjs`.
- Produces (CLI subcommand in `skills/reporig/scripts/cli.mjs`):
  - `node <skill-dir>/scripts/cli.mjs apply-audit --cwd <repo> [--agents-md <path>] [--write-reference <slug.md=path>]... [--write-scoped-agents <dir=path>]... [--claude-bridge] [--replace-claude-md] [--migrate-claude-skills <all|csv>] [--remove-legacy-files <csv>] [--update-gitignore] [--dry-run]`
  - Emits JSON: `{ ok: true, dryRun: boolean, changedFiles: string[], agentsMd, claudeMd, references, scopedAgents, migratedClaudeSkills, removedLegacyFiles, gitignore, warnings: string[] }`.

- [ ] **Step 1: Write failing tests for `cli.mjs apply-audit` in `tests/audit-modes.test.mjs`**

Add E2E CLI tests running `node skills/reporig/scripts/cli.mjs apply-audit ...` against temp repos asserting:
- Fails cleanly (`exit 1`) if zero mutation flags are provided.
- Rejects `--agents-md` scratch file containing `<!-- reporig:start -->` or `<!-- reporig:end -->` (Review Focus #2).
- `--dry-run` previews `AGENTS.md`, `--write-reference`, `--write-scoped-agents`, `--claude-bridge`, `--remove-legacy-files`, and `--update-gitignore`, validates staged pointers and Tier 1 budgets, and leaves every repo file untouched (Review Focus #4).
- Real apply writes clean unfenced `AGENTS.md` (normalizing `agents.md` -> `AGENTS.md`), writes `.agents/references/<slug>.md` and `<subdir>/AGENTS.md`, writes `@AGENTS.md` `CLAUDE.md` (refusing/warning on non-bridge `CLAUDE.md` unless `--replace-claude-md` is passed), removes allowlisted legacy files, updates `.gitignore` with `.env*` / `!.env.example`, and leaves ZERO `.agents/reporig.json` and ZERO `.agents/skills/reporig*`.
- `--migrate-claude-skills all` consolidates custom `.claude/skills/<custom>` into `.agents/skills/<custom>` and links `.claude/skills -> ../.agents/skills` without adding `reporig` or `reporig-audit`.
- Simulated write failure triggers rollback leaving prior `AGENTS.md` and files intact (Review Focus #4).

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/audit-modes.test.mjs`
Expected: FAIL (`Unknown subcommand: apply-audit`).

- [ ] **Step 3: Implement `handleApplyAudit` and shared staging/rollback helpers in `skills/reporig/scripts/cli.mjs`**

- Add `'apply-audit'` to `SUBCOMMANDS` and dispatch in `main()`.
- Reuse existing `parseAndValidateWriteReferences`, `parseAndValidateWriteScopedAgents`, `parseAndValidateLegacyFiles`, `parseAllOrSkillListFlag`, `validateAgentsMdPointers`, `applyClaudeMd`, and `computeGitignoreUpdate`.
- Enforce fence rejection (`scanFenceMarkers(agentsText)` must have zero start/end markers), case normalization (`agents.md` -> `AGENTS.md`), and full snapshot-and-rollback across every touched file and migrated skill directory.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/audit-modes.test.mjs tests/cli-e2e.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit Task 5**

```bash
git add skills/reporig/scripts/cli.mjs tests/audit-modes.test.mjs
git commit -m "feat(cli): add deterministic apply-audit subcommand for slim one-shot refactors"
```

---

### Task 6: Audit-Managed CLI Flows (`preset --mode audit`, `apply` in `"audit"` mode, `--ack-findings`)

**Files:**
- Modify: `skills/reporig/scripts/cli.mjs`
- Test: `tests/audit-modes.test.mjs`

**Interfaces:**
- Consumes: `buildAuditConfig` from `./schema.mjs`, `loadAuditRubricMeta` from `./rubric.mjs`, `draftUpgradedConfig` with `ackFindings` from `./upgrades.mjs`.
- Produces (CLI enhancements in `skills/reporig/scripts/cli.mjs`):
  - `preset --mode audit --cwd <repo>` (rejects `--id` when `--mode audit`).
  - `apply --cwd <repo> --config <audit-draft> [--agents-md <scratch>] [--write-reference ...] [--write-scoped-agents ...] [--replace-claude-md] [--migrate-claude-skills ...] [--remove-legacy-files ...] [--skip-skills] [--dry-run]`: rejects `--agents-md` when `managementMode === 'full'`; in `'audit'` mode writes unfenced `AGENTS.md` (or preserves existing unfenced `AGENTS.md`, warning if existing file has a fence), skips SDLC references, self-vendors only `reporig` + `reporig-audit` (plus `.claude/skills` link and `THIRD_PARTY_NOTICES.md` when configured), and stamps `audit.rubricVersion` + `audit.lastAuditedAt`.
  - `draft-upgrades` and `ack-upgrades`: accept optional `--ack-findings <csv>`.

- [ ] **Step 1: Write failing tests in `tests/audit-modes.test.mjs`**

Add E2E CLI tests asserting:
- `preset --mode audit --cwd <repo>` outputs schema-valid `managementMode: 'audit'` config with `sdlc: null`, `providers: null`, `skills.packs: []`, `skills.thirdPartyNotices: 'file'` on an MIT repo (and `'none'` on an unlicensed repo), and `audit.rubricVersion` set; `preset --mode audit --id lightweight` fails cleanly.
- `apply` with `managementMode: 'audit'` and `--agents-md <scratch>`: writes unfenced `AGENTS.md` (no `<!-- reporig:start -->`), self-vendors `.agents/skills/reporig/` (including `references/audit-rubric.md`) and `.agents/skills/reporig-audit/`, links `.claude/skills`, writes `.agents/THIRD_PARTY_NOTICES.md` on MIT repo, stamps `audit.rubricVersion` and `audit.lastAuditedAt` in `.agents/reporig.json`, and preserves custom skills.
- `apply` with `managementMode: 'audit'` and omitted `--agents-md` on a repo whose `AGENTS.md` already has a reporig fence preserves `AGENTS.md` verbatim and emits a clear warning (Review Focus #2); `--agents-md` with a fence fails cleanly; `--agents-md` in `managementMode: 'full'` fails cleanly.
- `ack-upgrades --cwd <repo> --ack-findings exec-autonomy-tiers` and `draft-upgrades --cwd <repo> --out <draft> --ack-findings exec-autonomy-tiers` persist `audit.acknowledgedFindings` and stamp `audit.rubricVersion` / `lastAuditedAt`.
- Option 2 -> Option 3 upgrade: running `apply` with a `managementMode: 'full'` draft (with a local test skill pack) over an existing `managementMode: 'audit'` repo splices the managed fence around the existing `AGENTS.md` header, preserves `audit.acknowledgedFindings`, installs the third-party pack, and keeps self-vendored `reporig` and `reporig-audit` intact (Review Focus #5).

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/audit-modes.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement `preset --mode audit`, `apply` audit mode, and `--ack-findings` in `skills/reporig/scripts/cli.mjs`**

- Update `handlePreset` to accept `--mode` (`'full' | 'audit'`, default `'full'`) and emit `buildAuditConfig(...)` when `--mode audit`.
- Update `handleApply` to accept `--agents-md`, validate mode compatibility (`--agents-md` only in `'audit'`, `--non-managed-header` only in `'full'`), branch `AGENTS.md` and `renderReferenceFiles` cleanly for `config.managementMode === 'audit'`, sync self-vendored `reporig` + `reporig-audit` + `.claude/skills` + notices cleanly with empty `skills.packs`, and stamp `audit.rubricVersion` / `lastAuditedAt`.
- Update `handleDraftUpgrades` and `handleAckUpgrades` to parse `--ack-findings <csv>` and forward to `draftUpgradedConfig` / `ack-upgrades` write path.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/audit-modes.test.mjs tests/cli-e2e.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit Task 6**

```bash
git add skills/reporig/scripts/cli.mjs tests/audit-modes.test.mjs
git commit -m "feat(cli): support preset --mode audit, audit-managed apply, and --ack-findings"
```

---

### Task 7: Skill Playbooks, Documentation, and Compliance Tests

**Files:**
- Modify: `skills/reporig/SKILL.md`
- Modify: `skills/reporig-audit/SKILL.md`
- Modify: `.agents/references/architecture.md`
- Modify: `README.md`
- Modify: `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: `apply-audit`, `preset --mode audit`, `apply --agents-md`, `--ack-findings`, and `references/audit-rubric.md` from Tasks 1 to 6.
- Produces: Synchronized `/reporig` and `/reporig-audit` operational playbooks and passing skill compliance / full `reporig` test suite.

- [ ] **Step 1: Update `tests/skill-compliance.test.mjs` with new contract assertions first (TDD)**

Update the `skills/reporig-audit/SKILL.md` compliance test and `skills/reporig/SKILL.md` compliance tests to assert:
- Both `skills/reporig/SKILL.md` and `skills/reporig-audit/SKILL.md` reference `apply-audit`, `preset --mode audit`, `references/audit-rubric.md`, clearly separate Neutral Core findings from Agentic Execution Advisories, present the 4-way post-audit menu, disclose Option 2 self-vendoring of `reporig` and `reporig-audit` upfront, require `--dry-run` confirmation before any edit, and remain strictly read-only during inspection.
- `skills/reporig-audit/` still has zero duplicated `scripts/` or `references/` directories.
- `skills/reporig/SKILL.md` documents the brownfield front-door audit pause in interactive Setup Mode, Audit-Managed Update Mode (`managementMode === "audit"`), and `--ack-findings`.
- `skills/reporig/SKILL.md` and `skills/reporig-audit/SKILL.md` contain zero em dashes or spaced hyphens.

- [ ] **Step 2: Run compliance test to verify it fails**

Run: `node --test tests/skill-compliance.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Update `skills/reporig/SKILL.md`, `skills/reporig-audit/SKILL.md`, `.agents/references/architecture.md`, and `README.md`**

- Update `skills/reporig/SKILL.md`:
  - Add `apply-audit` to Core Rule 2 subcommands.
  - Update Step 0 `/reporig audit` routing to the full Scorecard (Neutral Core + separated Agentic Execution Advisories) + 4-way Post-Audit Menu (Options 1 to 4).
  - Update Setup Mode: when `inspect.brownfield.hasFootprint` is `true` in interactive runs (and not `/reporig reset`), run the audit + scorecard and pause at the 4-way menu before Stage 1 (Option 1 -> `apply-audit`, Option 2 -> `preset --mode audit` -> `apply` with upfront self-vendoring disclosure, Option 3 -> Setup Mode Stages 1 to 4, Option 4 -> read-only exit).
  - Update Update Mode: branch on `inspect.managementMode === "audit"` (self-update `reporig` first -> `audit` + `check-upgrades` with rubric delta -> apply unfenced edits via `--agents-md` or `ack-upgrades --ack-findings`, plus quiet option to upgrade to Full Setup) vs `"full"`.
- Update `skills/reporig-audit/SKILL.md`:
  - Update description and Core Rules for the gated-mutation contract (strictly read-only during inspection and scorecard; executes Options 1 and 2 via single-sourced `cli.mjs` only after explicit user selection and `--dry-run` confirmation; Option 3 hands off to `/reporig` Setup Mode; explicit read-only invocations stop after the Scorecard).
  - Keep concise (`<= 140` lines), resolving `<reporig-skill-dir>/references/audit-rubric.md` alongside `cli.mjs`.
- Update `.agents/references/architecture.md` and `README.md` to document `references/audit-rubric.md`, `scripts/rubric.mjs`, `apply-audit`, `preset --mode audit`, `managementMode: "audit"`, and the 4-way post-audit menu.

- [ ] **Step 4: Run the full `timothyjordan/reporig` test suite**

Run: `npm test` (inside `/home/antigravity/timothyjordan/reporig`)
Expected: ALL test suites PASS with zero failures.

- [ ] **Step 5: Commit Task 7**

```bash
git add skills/reporig/SKILL.md skills/reporig-audit/SKILL.md .agents/references/architecture.md README.md tests/skill-compliance.test.mjs
git commit -m "docs(skills): add 4-way audit menu, audit-managed update mode, and rubric playbook"
```

---

### Task 8: Weekly Rubric Freshness in `timothyjordan/reporig-internal`

**Files (in `/home/antigravity/timothyjordan/reporig-internal`):**
- Modify: `scripts/probe.mjs`
- Modify: `RUNBOOK.md`
- Modify: `prompts/weekly-research.md`
- Modify: `tests/probe.test.mjs`

**Interfaces:**
- Consumes: `<reporigDir>/skills/reporig/references/audit-rubric.md` format from Task 1 (`rubricVersion`, `lastReviewed`, `harnesses`, `### [rule-id]` + `Meta: category=... | updated=...`).
- Produces (exported from `reporig-internal/scripts/probe.mjs`):
  - `parseAuditRubric(markdown: string) -> { ok: boolean, rubricVersion: string | null, lastReviewed: string | null, harnesses: string[], rules: Array<{ id, category, scope, detection, updated }>, coreRuleIds: string[], advisoryRuleIds: string[], error: string | null }`
  - `probeAuditRubric(reporigDir: string, previousSnapshot?: object | null, nowDate?: Date) -> { ok: boolean, path: string, rubricVersion: string | null, lastReviewed: string | null, daysSinceLastReviewed: number | null, harnesses: string[], coreRuleIds: string[], advisoryRuleIds: string[], changedSinceLastRun: boolean, error: string | null }`
  - Weekly probe JSON includes top-level `auditRubric`, and `--init-ledger` persists `rubricSnapshot`.

- [ ] **Step 1: Write failing tests in `timothyjordan/reporig-internal/tests/probe.test.mjs`**

Add tests asserting:
- `parseAuditRubric` parses valid rubric frontmatter, `harnesses`, `coreRuleIds`, `advisoryRuleIds`, and per-rule `updated` dates.
- `parseAuditRubric` returns `{ ok: false, error: <non-empty> }` on malformed frontmatter (Review Focus #3).
- `probeAuditRubric` reads `skills/reporig/references/audit-rubric.md` from a temp repo, computes `daysSinceLastReviewed`, sets `changedSinceLastRun: true` when `rubricVersion` or rule IDs differ from `previousSnapshot` (and `false` when identical), and returns `{ ok: false, error: ... }` cleanly when the file is missing (Review Focus #3).

- [ ] **Step 2: Run `reporig-internal` tests to verify they fail**

Run: `npm test` (inside `/home/antigravity/timothyjordan/reporig-internal`)
Expected: FAIL (`parseAuditRubric` / `probeAuditRubric` not exported).

- [ ] **Step 3: Implement `parseAuditRubric` and `probeAuditRubric` in `scripts/probe.mjs` and update `RUNBOOK.md` and `prompts/weekly-research.md`**

- Implement `parseAuditRubric` and `probeAuditRubric` in `scripts/probe.mjs`, wire `auditRubric` into `main()` output, and include `rubricSnapshot` in `--init-ledger`.
- Update `RUNBOOK.md`:
  - Expand Track 3 to **Harness, `AGENTS.md`, and Agentic Coding Best Practices**, adding GitHub Copilot to the harness checklist, adding evidence-backed agentic coding/execution research, and requiring diffs directly against `skills/reporig/references/audit-rubric.md` and `skills/reporig/scripts/audit.mjs` (noting `rubricVersion`, per-rule `updated`, and `## Changelog` bumps in proposed Linear issues).
  - Update Step 5 to persist `rubricSnapshot` in `state/ledger.json` and summarize `auditRubric` status in `reports/YYYY-MM-DD.md`.
- Update `prompts/weekly-research.md` Step 2 and Step 5 to reflect Track 3's expanded scope and `auditRubric` inspection.
- Verify zero em dashes or non-bullet spaced hyphens in modified `reporig-internal` docs.

- [ ] **Step 4: Run `reporig-internal` tests to verify they pass**

Run: `npm test` (inside `/home/antigravity/timothyjordan/reporig-internal`)
Expected: PASS.

- [ ] **Step 5: Verify end-to-end probe against local `timothyjordan/reporig` branch (read-only)**

Run: `node scripts/probe.mjs --reporig-dir /home/antigravity/timothyjordan/reporig --skip-linear --out /tmp/test-probe.json` (or dry unit invocation verifying `auditRubric.ok === true` against `skills/reporig/references/audit-rubric.md`, then remove `/tmp/test-probe.json`).

- [ ] **Step 6: Commit Task 8 in `timothyjordan/reporig-internal`**

Note: Per `reporig-internal/AGENTS.md` (and `reporig/AGENTS.md` sibling-repo gate), confirm with the user before committing/pushing changes to `timothyjordan/reporig-internal`, then commit directly to `main` in `reporig-internal` once approved.
