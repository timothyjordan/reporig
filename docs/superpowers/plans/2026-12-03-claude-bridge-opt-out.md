# Configurable `CLAUDE.md` Bridge Opt-Out Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a top-level boolean `claudeBridge` option (default `true`) to `.agents/reporig.json` and portable user profiles so teams on Claude Code v2.1.277+ can opt out of root `CLAUDE.md` scaffolding and drift checks while keeping `.claude/skills` managed.

**Architecture:** Wire `claudeBridge` through schema normalization and portable profile extraction/drafting, pass `config.claudeBridge` into `applyClaudeMd` in `cli.mjs` and `upgrades.mjs`, guard `--replace-claude-md` and warn (without deleting) when `claudeBridge: false` encounters an existing root `CLAUDE.md`, and update `audit.mjs` and docs (`SKILL.md`, `README.md`).

**Tech Stack:** Node.js 20+ native ESM (`"type": "module"`), `node:test`, zero external runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-claude-bridge-opt-out-design.md`

## Global Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM only.
- `schemaVersion` stays `1`; existing `.agents/reporig.json` files and profiles omitting `claudeBridge` default to `claudeBridge: true`.
- Never silently delete an existing `CLAUDE.md` when `claudeBridge` is `false`.
- `.claude/skills -> ../.agents/skills` remains managed unconditionally regardless of `claudeBridge`.
- Plain, direct English in docs, warnings, and comments; no em dashes or spaced hyphens as sentence punctuation.
- Full test suite (`npm test`) must pass before every commit.

## Review Focus

- Existing `claude.md` (lowercase) on disk when `claudeBridge: false`: `cli.mjs apply` and `upgrades.mjs` must neither case-rename it to `CLAUDE.md` nor report `CLAUDE.md` drift, while `apply` still warns that an existing root `CLAUDE.md` suppresses native `AGENTS.md` loading.
- `--replace-claude-md` combined with `claudeBridge: false`: `cli.mjs apply` must fail with a clear `CliError` before mutating any files.
- `AGENTS.md` pointer validation when `claudeBridge: false`: `'CLAUDE.md'` must not be added to `additionalValidPaths`, so a broken pointer to `CLAUDE.md` is caught if `CLAUDE.md` does not exist.
- Older saved user profiles omitting `claudeBridge`: `profiles.mjs` must normalize them to `claudeBridge: true` without throwing, and two profiles differing only in `claudeBridge` must not collide in canonical deduplication.
- `claudeBridge` set to a non-boolean value (such as `"false"` or `0`) in `reporig.json` or a profile: `validateConfig` and `profiles.mjs` must reject it with a clear validation error.

---

### Task 1: Add `claudeBridge` to Schema and Portable Profiles

**Files:**
- Modify: `skills/reporig/scripts/schema.mjs:131-157,253-282,713-729`
- Modify: `skills/reporig/scripts/profiles.mjs:54-100,217-231,282-323,386-405`
- Test: `tests/schema.test.mjs`, `tests/profiles.test.mjs`

**Interfaces:**
- Produces:
  - `buildConfigFromPreset(presetId, partialOverrides)` returning config with top-level `claudeBridge: boolean` (default `true`).
  - `validateConfig(raw)` normalizing omitted `raw.claudeBridge` to `true`, preserving boolean `raw.claudeBridge`, and rejecting non-boolean `raw.claudeBridge` with `'claudeBridge must be a boolean when provided.'`.
  - `extractPortablePreferences(config)`, `summarizePreferences(preferences)`, `draftConfigFromProfile({ profile, inspection })`, and `canonicalizePreferences(preferences)` preserving `claudeBridge` (defaulting omitted profile values to `true`).

- [ ] **Step 1: Write failing schema and profile tests**

In `tests/schema.test.mjs`, add tests asserting:
- `buildConfigFromPreset('solo-fast')` sets `claudeBridge: true`, and `buildConfigFromPreset('solo-fast', { claudeBridge: false })` sets `claudeBridge: false`.
- `validateConfig` defaults omitted `claudeBridge` to `true`, accepts `claudeBridge: false`, and rejects `claudeBridge: 'false'` with an error mentioning `claudeBridge`.

In `tests/profiles.test.mjs`, add tests asserting:
- `extractPortablePreferences` and `draftConfigFromProfile` round-trip `claudeBridge: false`.
- A legacy profile object omitting `claudeBridge` validates cleanly and drafts `claudeBridge: true`.
- Saving or comparing two profiles differing only in `claudeBridge` (`true` vs `false`) produces distinct canonical representations (no duplicate-content collision).
- A profile with non-boolean `claudeBridge: 'no'` throws `ProfileError`.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/schema.test.mjs tests/profiles.test.mjs`
Expected: FAIL on the new `claudeBridge` assertions.

- [ ] **Step 3: Implement `claudeBridge` in `schema.mjs` and `profiles.mjs`**

In `skills/reporig/scripts/schema.mjs`:
- In `buildConfigFromPreset`: set `claudeBridge: Object.prototype.hasOwnProperty.call(overrides, 'claudeBridge') ? overrides.claudeBridge : true`.
- In `validateConfig`: validate `if (raw.claudeBridge !== undefined && typeof raw.claudeBridge !== 'boolean')` pushing `'claudeBridge must be a boolean when provided.'`, and include `claudeBridge: raw.claudeBridge ?? true` in the returned `value`.

In `skills/reporig/scripts/profiles.mjs`:
- Include `claudeBridge: validated.claudeBridge` in `extractFromNormalizedConfig`.
- Pass `claudeBridge: rawPreferences.claudeBridge` into `syntheticConfig` in `validatePreferencesObject`.
- Include `claudeBridge: normalized.claudeBridge` in `summarizePreferences`.
- Pass `claudeBridge: adapted.claudeBridge` into `rawDraft` in `draftConfigFromProfile`.
- Include `claudeBridge: p.claudeBridge` in `canonicalizePreferences`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/schema.test.mjs tests/profiles.test.mjs`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/schema.mjs skills/reporig/scripts/profiles.mjs tests/schema.test.mjs tests/profiles.test.mjs
git commit -m "feat(schema): add claudeBridge config and profile option (TJ-2064)"
```

---

### Task 2: Wire `claudeBridge` Through `cli.mjs apply` and `upgrades.mjs`

**Files:**
- Modify: `skills/reporig/scripts/cli.mjs:1320-1410,1450-1515`
- Modify: `skills/reporig/scripts/upgrades.mjs:374-390`
- Test: `tests/cli-e2e.test.mjs`, `tests/upgrades.test.mjs`

**Interfaces:**
- Consumes: `config.claudeBridge` (boolean, default `true`) from Task 1 and `applyClaudeMd({ existingContent, includeClaudeBridge, replaceExisting })` from `skills/reporig/scripts/render-agents-md.mjs`.
- Produces:
  - `cli.mjs apply` skipping `CLAUDE.md` creation/modification/case-normalization when `config.claudeBridge === false`, rejecting `--replace-claude-md` with a `CliError` when `config.claudeBridge === false`, omitting `'CLAUDE.md'` from `additionalValidPaths` when `config.claudeBridge === false`, and emitting a warning when `config.claudeBridge === false` while a root `CLAUDE.md` (case-insensitive) exists on disk.
  - `upgrades.mjs` (`checkUpgrades`) skipping `CLAUDE.md` drift and case-rename checks when `config.claudeBridge === false`.

- [ ] **Step 1: Write failing E2E and upgrade drift tests**

In `tests/cli-e2e.test.mjs`, add tests asserting:
- Applying a config with `claudeBridge: false` on a greenfield repo creates `AGENTS.md` and `.claude/skills` symlink, does NOT create `CLAUDE.md`, and reports `claudeMdWritten: false` (or equivalent dry-run/apply status).
- Applying `claudeBridge: false` on a repo with an existing `CLAUDE.md` (or lowercase `claude.md`) preserves the file untouched (no delete, no overwrite, no case rename) and emits a warning mentioning `claudeBridge` and `CLAUDE.md` suppressing native `AGENTS.md` loading.
- Passing `--replace-claude-md` with `claudeBridge: false` exits non-zero with an error explaining the conflict and leaves files untouched.
- With `claudeBridge: false` and no `CLAUDE.md`, an `AGENTS.md` referencing `CLAUDE.md` triggers the broken pointer warning.

In `tests/upgrades.test.mjs`, add tests asserting:
- `checkUpgrades` on a repo configured with `claudeBridge: false` and no `CLAUDE.md` does NOT report `CLAUDE.md` in `liveSignals` / `driftedPaths` (no `hygiene:managed-drift` advisory for `CLAUDE.md`).
- `checkUpgrades` on a repo configured with `claudeBridge: false` and a lowercase `claude.md` does NOT report `CLAUDE.md` drift.

- [ ] **Step 2: Run targeted tests to verify they fail**

Run: `node --test tests/cli-e2e.test.mjs tests/upgrades.test.mjs`
Expected: FAIL on the new `claudeBridge: false` assertions.

- [ ] **Step 3: Implement `claudeBridge` handling in `cli.mjs` and `upgrades.mjs`**

In `skills/reporig/scripts/cli.mjs`:
- Compute `const includeClaudeBridge = config.claudeBridge !== false;`.
- If `replaceClaudeMd && !includeClaudeBridge`, throw `new CliError('--replace-claude-md cannot be used when claudeBridge is false.')`.
- Pass `includeClaudeBridge` to `applyClaudeMd(...)`.
- Gate `claudeWouldNormalizeCaseFrom` on `includeClaudeBridge`: only non-null when `includeClaudeBridge && existingClaudeFilename && existingClaudeFilename !== 'CLAUDE.md'`.
- Gate `shouldWriteClaude` on `includeClaudeBridge`.
- Only include `'CLAUDE.md'` in `validateAgentsMdPointers`'s `additionalValidPaths` when `includeClaudeBridge` is `true`.
- When `!includeClaudeBridge && existingClaudeMd !== null`, push a warning to `applyWarnings`:
  `claudeBridge is false, but ${existingClaudeFilename} still exists at the repository root. Claude Code ignores AGENTS.md (and nested subdirectory AGENTS.md files) when a root CLAUDE.md is present unless Project instructions is set to claude-md-and-agents-md; remove ${existingClaudeFilename} once its rules are in AGENTS.md.`

In `skills/reporig/scripts/upgrades.mjs`:
- Compute `const includeClaudeBridge = config.claudeBridge !== false;`.
- Pass `includeClaudeBridge` to `applyClaudeMd(...)` and gate `foundClaude.needsCaseRename` on `includeClaudeBridge`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/cli-e2e.test.mjs tests/upgrades.test.mjs`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/cli.mjs skills/reporig/scripts/upgrades.mjs tests/cli-e2e.test.mjs tests/upgrades.test.mjs
git commit -m "feat(cli): honor claudeBridge opt-out in apply and drift checks (TJ-2064)"
```

---

### Task 3: Update Audit Hint and Documentation (`audit.mjs`, `SKILL.md`, `README.md`)

**Files:**
- Modify: `skills/reporig/scripts/audit.mjs:1140-1155`
- Modify: `skills/reporig/SKILL.md:125-138`
- Modify: `README.md:15-25,45-55,65-75`
- Test: `tests/audit.test.mjs`, `tests/skill-compliance.test.mjs`

**Interfaces:**
- Consumes: `claudeBridge: false` config option from Tasks 1-2.
- Produces: Updated remediation copy in `audit.mjs` and documented opt-out policy in `SKILL.md` and `README.md`.

- [ ] **Step 1: Check existing assertions in `tests/audit.test.mjs` and `tests/skill-compliance.test.mjs`**

Run: `rg -n "bridge CLAUDE\.md|claudeBridge" tests/audit.test.mjs tests/skill-compliance.test.mjs`
Expected: Confirm whether any existing test pins the exact remediation string; update or add an assertion in `tests/audit.test.mjs` verifying the updated hint mentions `claudeBridge: false`.

- [ ] **Step 2: Update `audit.mjs`, `skills/reporig/SKILL.md`, and `README.md`**

- In `skills/reporig/scripts/audit.mjs`: update the `multiple-always-on-files` recommendation to note bridging `CLAUDE.md` via `@AGENTS.md` (or removing `CLAUDE.md` with `claudeBridge: false` when targeting Claude Code v2.1.277+).
- In `skills/reporig/SKILL.md`: add a concise note under Stage 3 / universal layout explaining that `CLAUDE.md` (`@AGENTS.md`) is generated by default for compatibility (older Claude Code versions, ephemeral CI containers, and `CLAUDE.local.md` users), and teams targeting Claude Code v2.1.277+ (especially monorepos using nested `<subdir>/AGENTS.md`) can opt out by setting `"claudeBridge": false` in `.agents/reporig.json` while `.claude/skills` remains linked.
- In `README.md`: mention the `claudeBridge: false` opt-out alongside the universal `CLAUDE.md` bridge description, noting that `.claude/skills -> ../.agents/skills` remains required.

- [ ] **Step 3: Run full test suite**

Run: `npm test`
Expected: All test suites PASS with zero failures.

- [ ] **Step 4: Commit**

```bash
git add skills/reporig/scripts/audit.mjs skills/reporig/SKILL.md README.md tests/audit.test.mjs
git commit -m "docs(reporig): document claudeBridge opt-out and update audit hint (TJ-2064)"
```
