# Saved Repository Preference Profiles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add named user-level repository preference profiles (`$XDG_CONFIG_HOME/reporig/profiles.json` / `~/.config/reporig/profiles.json`) so `/reporig` can apply saved workflows on new repositories without repeating the questionnaire and offer to save new setups only when no saved profile matches identically (`TJ-1957`).

**Architecture:** Introduce a focused `skills/reporig/scripts/profiles.mjs` module that delegates full-config validation and secret scanning to `schema.mjs`, extracts the portable workflow slice (stripping `project.*`, `autonomy.protectedPaths`, and skill pack lock metadata), adapts `sdlc.e2eTool` to target-repo Playwright/UI signals, and performs canonical identical-match checks (normalizing `providers.issues.projectHint` and repo-adapted `e2eTool`). Expose `node <skill-dir>/scripts/cli.mjs profiles <list|draft|match|save|delete>` while keeping `inspect`, `preset`, `validate`, `apply`, `check-updates`, and `update-skills` strictly repository-scoped, and wire profile selection and match-gated saving into `skills/reporig/SKILL.md` and `README.md`.

**Tech Stack:** Node.js 20+ native ESM (`node:fs`, `node:os`, `node:path`, `node:util`, `node:test`, `node:assert/strict`), `git` CLI, zero external npm dependencies.

**Spec:** `docs/superpowers/specs/2026-11-13-repo-preferences-design.md`

## Global Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM only.
- Protected path `skills/reporig/scripts/templates/` must not be modified.
- Zero em dashes (`\u2014`) and zero spaced-hyphen sentence punctuation (`\x20--?\x20`) in all source files, markdown docs, specs, plans, tests, and generated output (use numbered sub-lists `1.`, `2.` instead of indented `- ` bullets).
- `cli.mjs inspect`, `preset`, `validate`, `apply`, `check-updates`, and `update-skills` must never read or write `profiles.json`.
- Never store API keys, tokens, or secrets in `profiles.json`; reuse `validateConfig` from `schema.mjs` on both reads and writes.
- Pre-commit gate: `npm test` must pass with zero failures before every commit.

## Review Focus

1. **Corrupted or secret-tainted `profiles.json` on disk:** Reading or saving when `profiles.json` contains malformed JSON, unsupported `schemaVersion`, schema-invalid preferences, or leaked secret tokens (`lin_api_...`, `ghp_...`, `sk-...`) must fail loudly with structured errors (CLI exit `1`) instead of silently overwriting `profiles.json` or persisting credentials (tested in Task 1 `tests/profiles.test.mjs` and Task 2 `tests/cli-e2e.test.mjs`).
2. **Prototype-pollution, control-character, or blank profile names:** Profile names such as `"__proto__"`, `"constructor"`, `"prototype"`, `""`, `"   "`, names with control characters, or names exceeding 64 trimmed characters must be rejected cleanly without polluting `Object.prototype`, while names with spaces or hyphens (such as `"Work Web"`) trim and round-trip cleanly (tested in Task 1 `tests/profiles.test.mjs` and Task 2 `tests/cli-e2e.test.mjs`).
3. **Cross-surface `e2eTool` adaptation and per-repo `projectHint` changes causing false mismatch:** Applying a profile saved on a Playwright web repo (`e2eTool: 'playwright'`, `projectHint: 'web-app'`) onto a CLI repo (`e2eTool` adapted to `'none'`, `projectHint: 'cli-tool'`) and vice versa (`'none'` -> `'playwright'`) must still report `matched: true` in `profiles match --cwd <repo>`, while leaving custom `e2eTool` values such as `'cypress'` untouched (tested in Task 1 `tests/profiles.test.mjs` and Task 2 `tests/cli-e2e.test.mjs`).
4. **Multi-spine precedence preservation and order-insensitive array matching:** Multi-spine profiles (`2+` `kind: 'spine'` packs with `spinePrecedence`) must round-trip through `save` and `draft` validly, and configs whose `harnesses`, `autonomy.askFirst`, `autonomy.never`, or `skills.packs` arrays appear in a different order must still match identically (tested in Task 1 `tests/profiles.test.mjs`).
5. **Repo-only isolation when `REPORIG_PROFILES_PATH` is corrupted or absent:** Running `inspect`, `preset`, `validate`, or `apply` while `REPORIG_PROFILES_PATH` points to invalid JSON (or a nonexistent path) must succeed with zero reads or writes to `REPORIG_PROFILES_PATH` (tested in Task 2 `tests/cli-e2e.test.mjs`).

---

### Task 1: Implement `profiles.mjs` Store, Portable Preferences, Repo Adaptation, and Unit Suite

**Files:**
- Create: `skills/reporig/scripts/profiles.mjs`
- Modify: `.gitignore`
- Create: `tests/profiles.test.mjs`
- Modify: `tests/pack.test.mjs:26-36`

**Interfaces:**
- Consumes: `REPORIG_VERSION` from `skills/reporig/scripts/catalog.mjs`; `validateConfig` from `skills/reporig/scripts/schema.mjs`
- Produces (`skills/reporig/scripts/profiles.mjs`):
  1. `ProfileError extends Error` with `constructor(message, errors = null)`
  2. `resolveProfilesPath(explicitPath, env = process.env, platform = process.platform, homedir = os.homedir()) -> string`
  3. `validateProfileName(rawName) -> string` (returns trimmed name or throws `ProfileError`)
  4. `extractPortablePreferences(config) -> PreferencesObject`
  5. `summarizePreferences(preferences) -> { preset, prGate, harnesses, providers: { source, issues, ci, specs }, skillPacks }`
  6. `adaptPreferencesForInspection(preferences, inspection) -> { preferences, adaptations: Array<{ field, from, to, reason }> }`
  7. `draftConfigFromProfile({ profile, inspection }) -> { config, adaptations, confirmationsNeeded: string[] }`
  8. `arePreferencesIdentical(candidatePreferences, storedPreferences, inspection = null) -> boolean`
  9. `loadProfilesStore(profilesPath) -> { exists: boolean, profilesPath: string, profiles: Record<string, StoredProfile> }`
  10. `listSavedProfiles({ profilesPath }) -> { ok: true, profilesPath, exists, profiles: Array<{ name, savedAt, summary, preferences }> }`
  11. `draftNamedProfile({ name, inspection, profilesPath }) -> { ok: true, profileName, profilesPath, adaptations, confirmationsNeeded, config }`
  12. `matchSavedProfiles({ config, inspection = null, profilesPath }) -> { ok: true, profilesPath, matched: boolean, matchedProfile: string | null, matchedProfiles: string[], profileCount: number }`
  13. `saveNamedProfile({ name, config, overwrite = false, profilesPath }) -> { ok: true, profilesPath, overwritten: boolean, profile: { name, savedAt, summary, preferences } }`
  14. `deleteNamedProfile({ name, profilesPath }) -> { ok: true, profilesPath, deleted: string, remainingProfiles: string[] }`

- [ ] **Step 1: Write failing unit tests in `tests/profiles.test.mjs` and tarball check in `tests/pack.test.mjs`**

Create `tests/profiles.test.mjs` covering:
1. `resolveProfilesPath`: explicit `--profiles-file` beats `REPORIG_PROFILES_PATH`, which beats `XDG_CONFIG_HOME` (`<xdg>/reporig/profiles.json`), which beats platform defaults (`~/.config/reporig/profiles.json` on `darwin`/`linux` and `%APPDATA%\reporig\profiles.json` or `<home>\AppData\Roaming\reporig\profiles.json` on `win32`).
2. `validateProfileName`: trims `"  Work Web  "` -> `"Work Web"`, rejects `""`, `"   "`, `null`, names `> 64` chars, control chars (`"bad\nname"`), and reserved keys (`"__proto__"`, `"constructor"`, `"prototype"`).
3. `extractPortablePreferences`: strips `project.*`, `updatedAt`, `sdlc.autonomy.protectedPaths`, and per-pack `installedDirs`, `commitSha`, and `installedAt`, while keeping `harnesses`, `customHarnesses`, `sdlc`, `providers` (including `issues.projectHint`), `skills.packs` (`source`, `url`, `kind`, plus optional `includePaths` / `excludePaths` if present), and multi-spine `spinePrecedence`; rejects configs containing secret tokens (`lin_api_...`, `ghp_...`).
4. `adaptPreferencesForInspection` & `draftConfigFromProfile`:
   1. Adapts `e2eTool: 'playwright'` -> `'none'` when `!hasPlaywright && !hasFrontendUi`.
   2. Adapts `e2eTool: 'none'` -> `'playwright'` when `hasPlaywright === true`.
   3. Preserves custom `e2eTool: 'cypress'` unchanged across both web and CLI inspections.
   4. Populates `project` from `inspection`, resets `sdlc.autonomy.protectedPaths` to `[]`, resets pack runtime fields (`installedDirs: []`, `commitSha: null`, `installedAt: null`), and includes `'providers.issues.projectHint'` in `confirmationsNeeded` when `issues.id === 'linear'` or `issues.projectHint !== null` (when `issues.id !== 'none'`), omitting it when `issues.id === 'none'` or `issues.id === 'github-issues'` with `projectHint: null`.
5. `arePreferencesIdentical` & `matchSavedProfiles`:
   1. Matches across different `providers.issues.projectHint` values (`'cloudtracer'` vs `'orbital-api'` vs `null`) and different array orderings (`harnesses`, `autonomy.askFirst`, `autonomy.never`, `skills.packs`).
   2. Matches across repo-adapted `e2eTool` in both directions when `inspection` is supplied (`playwright` profile matched against `none` config on CLI inspection, and `none` profile matched against `playwright` config on Playwright inspection), while returning `matched: false` when `preset`, `prGate`, `providers.issues.id`, `writingStyle`, or `skills.packs` differ.
6. Store lifecycle (`listSavedProfiles`, `saveNamedProfile`, `deleteNamedProfile`):
   1. Missing `profiles.json` returns `exists: false, profiles: []` and `matched: false` without creating files on disk.
   2. Saving creates `profiles.json` with `0o600` mode (on POSIX), refuses duplicate names without `overwrite: true`, replaces cleanly with `overwrite: true`, supports multiple profiles sorted by `name`, and deletes named profiles cleanly (throwing `ProfileError` when missing).
   3. Corrupted JSON, wrong `schemaVersion`, or secret-containing `profiles.json` on disk throws `ProfileError` on `list`, `match`, `draft`, `save`, and `delete`.
7. Prose hygiene check asserting `skills/reporig/scripts/profiles.mjs` and `tests/profiles.test.mjs` contain zero `\u2014` and zero `/\x20--?\x20/` matches.

Also add `'skills/reporig/scripts/profiles.mjs'` to `requiredPaths` in `tests/pack.test.mjs`.

- [ ] **Step 2: Run `tests/profiles.test.mjs` and `tests/pack.test.mjs` to verify they fail**

Run: `node --test tests/profiles.test.mjs tests/pack.test.mjs`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` for `skills/reporig/scripts/profiles.mjs` and missing packed file in `tests/pack.test.mjs`).

- [ ] **Step 3: Implement `skills/reporig/scripts/profiles.mjs` and update `.gitignore`**

1. Append `.worktrees/` to `.gitignore`.
2. Create `skills/reporig/scripts/profiles.mjs` implementing all exported functions in the Interfaces block:
   1. Use `Object.create(null)` / `Object.hasOwn` for in-memory profile maps so arbitrary profile names never touch `Object.prototype`.
   2. Validate every incoming `config` and every stored profile entry's `preferences` by constructing a synthetic config (`schemaVersion: 1`, `project: { name: 'profile-check', description: '', packageManager: 'npm', commands: {} }`, `sdlc: { ...prefs.sdlc, autonomy: { ...prefs.sdlc.autonomy, protectedPaths: [] } }`, `providers: prefs.providers`, `harnesses: prefs.harnesses`, `customHarnesses: prefs.customHarnesses`, `skills: prefs.skills`) and passing it through `validateConfig` from `schema.mjs`.
   3. Write `profiles.json` atomically via `fs.mkdirSync(dir, { recursive: true, mode: 0o700 })`, temporary file `<profilesPath>.<pid>.<Date.now()>.tmp` written with `{ encoding: 'utf8', mode: 0o600 }`, `fs.chmodSync(tmpPath, 0o600)` (ignoring non-POSIX errors), and `fs.renameSync(tmpPath, profilesPath)` (cleaning up `tmpPath` in `catch`).

- [ ] **Step 4: Run tests to verify green output**

Run: `npm test`
Expected: PASS (all existing suites plus `tests/profiles.test.mjs` and `tests/pack.test.mjs` pass with `0` failures).

- [ ] **Step 5: Commit Task 1**

```bash
git add .gitignore skills/reporig/scripts/profiles.mjs tests/profiles.test.mjs tests/pack.test.mjs
git commit -m "feat(profiles): add portable repo preference profile store and matcher (TJ-1957)"
```

---

### Task 2: Wire `cli.mjs profiles` Subcommand and End-to-End CLI Tests

**Files:**
- Modify: `skills/reporig/scripts/cli.mjs:20-42,807-847`
- Modify: `tests/cli-e2e.test.mjs:58-86,1115-1132`

**Interfaces:**
- Consumes: `ProfileError`, `resolveProfilesPath`, `listSavedProfiles`, `draftNamedProfile`, `matchSavedProfiles`, `saveNamedProfile`, `deleteNamedProfile` from `skills/reporig/scripts/profiles.mjs`; `inspectRepo` from `skills/reporig/scripts/inspect.mjs`
- Produces: `node <skill-dir>/scripts/cli.mjs profiles <list|draft|match|save|delete> [--name <name>] [--cwd <repo>] [--config <path>] [--overwrite] [--profiles-file <path>]` (also accepting `--action <action>` when no positional action argument is given), returning structured JSON and exit code `0` on success or `{ ok: false, error, errors? }` and exit code `1` on invalid input.

- [ ] **Step 1: Add failing E2E tests in `tests/cli-e2e.test.mjs`**

1. Update `runCli(args, options = {})` in `tests/cli-e2e.test.mjs` to merge `options.env` into the child process `env` so tests can set `REPORIG_PROFILES_PATH`.
2. Add an end-to-end `profiles` lifecycle test verifying:
   1. `profiles list` with nonexistent `REPORIG_PROFILES_PATH` exits `0` with `{ ok: true, exists: false, profiles: [] }` and does not create the file on disk.
   2. After rigging a web Playwright repo (`e2eTool: 'playwright'`, Linear `projectHint: 'portal'`, `autonomy.protectedPaths: ['src/gen/**']`), `profiles match --config <reporigJson> --cwd <webRepo>` returns `{ ok: true, matched: false, matchedProfile: null, profileCount: 0 }`.
   3. `profiles save --name personal --config <reporigJson>` exits `0`, creates `profiles.json` stripping `protectedPaths` and `commitSha`, and `profiles list` returns `personal` with accurate `summary`.
   4. Re-running `profiles save --name personal --config <reporigJson>` without `--overwrite` exits `1`, while `--overwrite` exits `0` with `overwritten: true`.
   5. `profiles match --config <reporigJson> --cwd <webRepo>` now returns `{ ok: true, matched: true, matchedProfile: 'personal', profileCount: 1 }`.
   6. On a second Python/CLI repo (no Playwright, no frontend UI), `profiles draft --name personal --cwd <pyRepo>` exits `0`, populates Python `project.*` commands, adapts `sdlc.e2eTool` from `'playwright'` to `'none'`, resets `protectedPaths` to `[]`, and lists `'providers.issues.projectHint'` in `confirmationsNeeded`.
   7. Customizing `providers.issues.projectHint` to `'py-worker'` on that draft and running `apply --cwd <pyRepo> --config <draftPath> --skip-skills`, followed by `profiles match --config <pyRepo>/.agents/reporig.json --cwd <pyRepo>`, returns `matched: true` and `matchedProfile: 'personal'`.
   8. Changing `sdlc.preset` to `'lightweight'` on a third draft causes `profiles match` to return `matched: false`, allowing a second profile `oss` to be saved (`profileCount: 2`), and `profiles delete --name oss` removes `oss` leaving `remainingProfiles: ['personal']`.
3. Add CLI error and repo-isolation checks verifying:
   1. Missing/unknown profile action, missing `--name` or `--config`, saving a secret-containing config, or reading a corrupted `profiles.json` exits `1` with `{ ok: false }`.
   2. Running `inspect`, `preset`, `validate`, and `apply --skip-skills` when `REPORIG_PROFILES_PATH` points to a corrupted `profiles.json` all exit `0` without reading or modifying that file.

- [ ] **Step 2: Run `tests/cli-e2e.test.mjs` to verify the new tests fail**

Run: `node --test tests/cli-e2e.test.mjs`
Expected: FAIL (`Unknown subcommand "profiles"`).

- [ ] **Step 3: Implement `handleProfiles` and register `'profiles'` in `skills/reporig/scripts/cli.mjs`**

1. Add `'profiles'` to `SUBCOMMANDS`.
2. Import the profile functions and `ProfileError` from `./profiles.mjs`, and map `err instanceof ProfileError` alongside `CliError` in the top-level error handler (`const errors = err instanceof CliError || err instanceof ProfileError ? err.errors : null`).
3. Implement `handleProfiles(restArgs)`:
   1. Extract positional action (`restArgs[0]` when it does not start with `'-'`, else parse `--action`), validating against `['list', 'draft', 'match', 'save', 'delete']`.
   2. Parse strict action-specific flags (`--profiles-file` on all actions; `--name` and `--cwd` on `draft`; `--config` and optional `--cwd` on `match`; `--name`, `--config`, and boolean `--overwrite` on `save`; `--name` on `delete`).
   3. Resolve `profilesPath = resolveProfilesPath(values['profiles-file'])`, call `inspectRepo(cwd)` when `draft` or `match --cwd` requires repo signals, invoke the corresponding `profiles.mjs` function, and `writeJson(result, 0)`.

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (all unit, CLI E2E, pack, and compliance tests pass with `0` failures).

- [ ] **Step 5: Commit Task 2**

```bash
git add skills/reporig/scripts/cli.mjs tests/cli-e2e.test.mjs
git commit -m "feat(cli): add profiles subcommand for listing, drafting, matching, and saving (TJ-1957)"
```

---

### Task 3: Update `SKILL.md`, `README.md`, and Skill Compliance Tests

**Files:**
- Modify: `skills/reporig/SKILL.md:10-48,94-118,216-235`
- Modify: `README.md:56-91`
- Modify: `tests/skill-compliance.test.mjs:114-131,150-210,401-415,455-476`

**Interfaces:**
- Consumes: `node <skill-dir>/scripts/cli.mjs profiles <list|draft|match|save|delete>` from Task 2
- Produces: Updated `/reporig` Setup Mode playbook (`skills/reporig/SKILL.md`) and user documentation (`README.md`) verified by `tests/skill-compliance.test.mjs`.

- [ ] **Step 1: Add failing compliance assertions in `tests/skill-compliance.test.mjs`**

Update `tests/skill-compliance.test.mjs` to assert:
1. `'profiles'` is included in the required `node <skill-dir>/scripts/cli.mjs <subcommand>` pattern check for `SKILL.md` and in the `README.md` CLI subcommands check.
2. `SKILL.md` `## Setup Mode` covers:
   1. Running `profiles list` (`node <skill-dir>/scripts/cli.mjs profiles list`) and offering saved profiles alongside the setup questionnaire when saved profiles exist.
   2. Running `profiles draft` (`node <skill-dir>/scripts/cli.mjs profiles draft`) when a saved profile is chosen and confirming `providers.issues.projectHint` before Stage 4 `validate` -> `apply --dry-run` -> `apply`.
   3. Running `profiles match` (`node <skill-dir>/scripts/cli.mjs profiles match`) after `cli.mjs apply` and offering `profiles save` (`node <skill-dir>/scripts/cli.mjs profiles save`) only when no saved profile matches identically (`matched` is `false`).
   4. Preserving the opt-in consent boundary for third-party home directories (`~/.claude`, `~/.gemini`, `~/.agents`, `~/.codex`, `~/.cursor`) outside `<repo>`.
3. `README.md` documents `profiles.json` (`~/.config/reporig/profiles.json`) and the `profiles` CLI subcommand.

- [ ] **Step 2: Run `tests/skill-compliance.test.mjs` to verify it fails**

Run: `node --test tests/skill-compliance.test.mjs`
Expected: FAIL (`SKILL.md` and `README.md` do not yet invoke or document `cli.mjs profiles`).

- [ ] **Step 3: Update `skills/reporig/SKILL.md` and `README.md`**

1. In `skills/reporig/SKILL.md`:
   1. In **Core Rules** (Rule 2), include profile operations alongside inspection, preset draft, validation, apply, and update checks.
   2. In **Setup Mode**, right after summarizing `inspect` signals:
      1. Run `node <skill-dir>/scripts/cli.mjs profiles list` to check `reporig`'s own saved profiles (`$XDG_CONFIG_HOME/reporig/profiles.json` or `~/.config/reporig/profiles.json`). If `profiles` is non-empty, present each saved profile (`name` and 1-line `summary`) alongside *"Use the setup questionnaire"*.
      2. **Saved Profile Fast Path:** When the user selects a saved profile, run `node <skill-dir>/scripts/cli.mjs profiles draft --name <profile-name> --cwd <repo>`, note any `adaptations` (such as `sdlc.e2eTool`), ask to confirm, update, or clear `providers.issues.projectHint` when listed in `confirmationsNeeded`, set a concise 1 to 2 sentence `project.description`, write `<draft-json>` to a temporary scratch file outside `<repo>/.agents/reporig.json`, and jump straight to **Stage 4 Step 3** (`validate` -> `apply --dry-run` -> `apply`).
      3. **Questionnaire Path:** When no saved profiles exist or the user chooses the questionnaire, offer the **Optional Local Scan** (keeping the explicit opt-in requirement before reading third-party local agent files outside `<repo>` in `~/.claude/`, `~/.gemini/`, `~/.agents/`, `~/.codex/`, and `~/.cursor/`) and walk through Stages 1 to 4.
   3. In **Stage 4**, add Step 6 after `cli.mjs apply` succeeds in interactive Setup Mode:
      1. Run `node <skill-dir>/scripts/cli.mjs profiles match --config <repo>/.agents/reporig.json --cwd <repo>`.
      2. Only when `matched` is `false`, ask whether the user wants to save these preferences as a named profile and, if accepted, run `node <skill-dir>/scripts/cli.mjs profiles save --name <profile-name> --config <repo>/.agents/reporig.json` (asking confirmation before passing `--overwrite` if `<profile-name>` already exists). When `matched` is `true`, do not offer to save because `matchedProfile` already matches identically.
      3. In non-interactive or autonomous runs, skip interactive profile prompts unless explicitly requested (`profiles draft`, `profiles save`, or `profiles delete` can still be run when instructed).
   4. Add an **Anti-Rationalization Table** row and **Red Flags** item forbidding hand-editing `~/.config/reporig/profiles.json` or offering to save a profile without checking `profiles match` first.
2. In `README.md`:
   1. Mention saved preference profiles (`~/.config/reporig/profiles.json` / `$XDG_CONFIG_HOME/reporig/profiles.json`) in the **Setup Mode** overview (reusing a saved profile upfront instead of the questionnaire, and match-gated saving after setup).
   2. Add `profiles` (`node skills/reporig/scripts/cli.mjs profiles <list|draft|match|save|delete> ...`) to the **Deterministic Engine CLI Reference** table.

- [ ] **Step 4: Run full test suite to verify green output**

Run: `npm test`
Expected: PASS (all suites passing with `0` failures, zero em dashes, and zero spaced hyphens).

- [ ] **Step 5: Commit Task 3**

```bash
git add skills/reporig/SKILL.md README.md tests/skill-compliance.test.mjs
git commit -m "docs(skill): wire saved preference profiles into Setup Mode and docs (TJ-1957)"
```
