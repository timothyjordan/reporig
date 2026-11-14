# Saved Repository Preference Profiles Design (`TJ-1957`)

## Intent and Why

Setting up multiple repositories with `/reporig` currently requires repeating the full multi-stage Setup Mode questionnaire every time (skill packs, spine precedence, SDLC preset, PR gate, cadence overrides, harnesses, and SDLC providers). Most developers and teams reuse a small set of standard workflows across their repositories (for example, a personal workflow, a work workflow, or separate web and CLI profiles).

`TJ-1957` introduces named preference profiles stored in the user's home configuration directory so that:
1. When setting up a new repository (or running `/reporig reset`), if one or more saved profiles exist, the user can pick any saved profile instead of walking through the questionnaire.
2. After setting up a repository, if none of the user's saved profiles already match the repository's portable preferences identically, `/reporig` offers to save those preferences as a named profile.
3. Multiple named profiles can coexist in a single standard user config file without leaking repository-specific paths, build commands, skill lock SHAs, or secrets across repositories.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Store named preference profiles in the standard user configuration directory: `$XDG_CONFIG_HOME/reporig/profiles.json` when `XDG_CONFIG_HOME` is set, defaulting to `~/.config/reporig/profiles.json` on macOS and Linux (and `%APPDATA%\reporig\profiles.json` on Windows when `XDG_CONFIG_HOME` is unset), with `--profiles-file <path>` and `REPORIG_PROFILES_PATH` overrides for deterministic testing and sandboxes.
  2. Capture the **portable workflow slice** in each profile: `harnesses`, `customHarnesses`, `sdlc` (excluding repository-specific `autonomy.protectedPaths`), `providers` (keeping `issues.projectHint` as a confirmable default on draft creation while excluding `projectHint` from identical-match comparisons), and `skills` (`packs` definitions without `installedDirs`, `commitSha`, or `installedAt`, plus `spinePrecedence`).
  3. Provide a deterministic `node <skill-dir>/scripts/cli.mjs profiles <action>` subcommand (`list`, `draft`, `match`, `save`, `delete`) backed by a dedicated `skills/reporig/scripts/profiles.mjs` module.
  4. Adapt `sdlc.e2eTool` cleanly when drafting from a saved profile onto a new repository (switching `'playwright'` to `'none'` when neither Playwright nor frontend UI signals exist, and switching `'none'` to `'playwright'` when Playwright is detected in the target repository), and account for that repo-level adaptation inside `profiles match` so applying a saved profile never triggers a false prompt to re-save a duplicate profile.
  5. Update `skills/reporig/SKILL.md` and `README.md` so interactive Setup Mode offers saved profiles upfront when available and offers to save a new profile after `apply` only when `profiles match` reports no identical match.
- **Non-Goals:**
  1. Using XML for profile serialization; JSON matches `.agents/reporig.json` and requires zero external npm dependencies in Node.js 20+.
  2. Cloud syncing or sharing user-home `profiles.json` across machines automatically (collaborators on a rigged repository already share the committed `.agents/reporig.json`).
  3. Automatically prompting to save profiles during routine Update Mode `check-updates` runs.
- **Anti-Goals:**
  1. Reading or writing `~/.config/reporig/profiles.json` implicitly inside `cli.mjs inspect`, `preset`, `validate`, `apply`, `check-updates`, or `update-skills`. Those commands must remain strictly repository-scoped.
  2. Storing API keys, tokens, or secrets inside `profiles.json`, or carrying repository-specific `project.*` commands, `autonomy.protectedPaths`, or `skills.packs[].commitSha` locks into another repository.
  3. Prompting the user to save a profile after Setup Mode when an existing saved profile already matches identically.

## Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM (`node:fs`, `node:os`, `node:path`, `node:util`) only.
- Protected path `skills/reporig/scripts/templates/` must not be modified.
- Prose and code across repository files must contain zero em dashes and zero spaced hyphens.
- Existing `.agents/reporig.json` validation rules and secret-token rejection (`schema.mjs`) must be reused so invalid or secret-bearing configs can never be written to `profiles.json`.
- Forward-compatible with `schema.mjs` evolutions (such as optional per-pack `includePaths` / `excludePaths`, optional `harnesses`, or `providers.issues` flags): `profiles.mjs` delegates full-config normalization to `validateConfig` rather than duplicating schema rules.

## Approaches Considered

1. **Approach A (Selected): Dedicated `profiles.mjs` module + `cli.mjs profiles` subcommand (`list`, `draft`, `match`, `save`, `delete`).**
   1. Keeps `inspect`, `preset`, `validate`, `apply`, `check-updates`, and `update-skills` 100% repository-scoped while giving `/reporig` deterministic CLI primitives for listing saved profiles, building a repo-inspected starter config from a profile, checking canonical equality (including repo-adapted `e2eTool`), and atomically saving or deleting profiles.
   2. *Trade-off:* Adds one new CLI subcommand and module, in exchange for strict repo-only isolation on existing commands, deterministic matching, secret scanning, and full unit/E2E test coverage via `--profiles-file` and `REPORIG_PROFILES_PATH`.
2. **Approach B (Rejected): Fold profile reads and saves into `inspect`, `preset`, and `apply`.**
   1. *Why rejected:* Causes `inspect` and `apply` to touch `$HOME` during Update Mode, CI runs, and restricted sandboxes where home-directory access is unwanted or blocked.
3. **Approach C (Rejected): Prompt-only profile handling in `SKILL.md`.**
   1. *Why rejected:* Agent-side JSON diffing drifts on default values, array ordering, and `e2eTool` adaptations, risks leaking repo-specific fields or tokens into `$HOME`, and cannot be verified by `npm test`.

## User-Decided Behavior

1. **Portable workflow slice:** Saved profiles store `sdlc` (excluding `protectedPaths`), `providers` (confirming or clearing `issues.projectHint` when drafting for a new repo, and ignoring `projectHint` when checking identical matches), `skills` (`packs` and `spinePrecedence` without lock SHAs or `installedDirs`), and harness selections (`harnesses` / `customHarnesses`).
2. **New-repo fast path:** In Setup Mode, when saved profiles exist, the user can pick any saved profile or use the questionnaire. Picking a profile populates `project.*` (`name`, `packageManager`, `commands`) from `inspect`, adapts `e2eTool` to the repo's Playwright/UI signals, asks only to confirm or clear repo-specific hints (`providers.issues.projectHint` when an issue tracker is active, plus a concise `project.description`), and proceeds straight to `validate` -> `apply --dry-run` -> `apply`.
3. **Save-on-mismatch after Setup Mode:** After `cli.mjs apply` completes in Setup Mode, `/reporig` checks `cli.mjs profiles match --config <repo>/.agents/reporig.json --cwd <repo>`. Only when no saved profile matches identically does `/reporig` offer to save the preferences as a named profile.
4. **Architecture:** Build Approach A (`skills/reporig/scripts/profiles.mjs` + `cli.mjs profiles`).

## Detailed Technical Specification

### 1. Profile Storage Path and File Format (`skills/reporig/scripts/profiles.mjs`)

- **Path resolution (`resolveProfilesPath(explicitPath, env = process.env, platform = process.platform, homedir = os.homedir())`):**
  1. If `explicitPath` is a non-empty string, return `path.resolve(explicitPath.trim())`.
  2. Else if `env.REPORIG_PROFILES_PATH` is a non-empty string, return `path.resolve(env.REPORIG_PROFILES_PATH.trim())`.
  3. Else if `env.XDG_CONFIG_HOME` is a non-empty string, return `path.join(path.resolve(env.XDG_CONFIG_HOME.trim()), 'reporig', 'profiles.json')`.
  4. Else if `platform === 'win32'`, resolve `base = env.APPDATA?.trim() || path.join(homedir, 'AppData', 'Roaming')` and return `path.join(base, 'reporig', 'profiles.json')`.
  5. Else (macOS, Linux, BSD), return `path.join(homedir, '.config', 'reporig', 'profiles.json')`.
- **On-disk JSON schema (`schemaVersion: 1`):**
  ```json
  {
    "schemaVersion": 1,
    "profiles": {
      "personal": {
        "name": "personal",
        "savedAt": "2026-11-13T23:15:00.000Z",
        "preferences": {
          "harnesses": ["claude-code", "antigravity"],
          "customHarnesses": [],
          "sdlc": {
            "preset": "adversarial-zero-trust",
            "intentPlanning": "spec-and-plan",
            "verificationOracle": "adversarial-spec-oracle",
            "e2eTool": "playwright",
            "commitCadence": "per-task",
            "pushCadence": "when-all-tasks-complete",
            "prGate": "local-test-before-pr",
            "prGateCustom": null,
            "mergeGate": "explicit-user-approval",
            "issueCadence": "all-work",
            "autonomy": {
              "askFirst": [
                "new-dependencies",
                "existing-migrations-and-contracts",
                "ci-and-deploy-configs",
                "other-repositories"
              ],
              "never": [
                "secrets-and-env-files",
                "hand-edit-lockfiles-or-generated",
                "weaken-spec-tests-without-triage",
                "commit-or-force-push-main"
              ]
            },
            "writingStyle": {
              "plainEnglish": true,
              "noEmDashes": true
            }
          },
          "providers": {
            "source": { "id": "github", "customName": null, "notes": null },
            "issues": { "id": "linear", "projectHint": "reporig", "customName": null, "notes": null },
            "ci": { "id": "github-actions", "customName": null, "notes": null },
            "specs": {
              "id": "in-repo",
              "specsDir": "docs/superpowers/specs",
              "plansDir": "docs/superpowers/plans",
              "customName": null,
              "notes": null
            }
          },
          "skills": {
            "packs": [
              {
                "source": "obra/superpowers",
                "url": "https://github.com/obra/superpowers.git",
                "kind": "spine"
              }
            ],
            "spinePrecedence": null
          }
        }
      }
    }
  }
  ```
- **Profile name validation (`validateProfileName(rawName)`):**
  1. Must be a string whose trimmed length is between `1` and `64` characters.
  2. Must not contain control characters (`[\x00-\x1f\x7f]`) or reserved object keys (`__proto__`, `constructor`, `prototype`).
  3. Stored `profiles` maps are instantiated and accessed safely with `Object.hasOwn` so arbitrary profile names never collide with `Object.prototype`.
- **Profile store validation and atomic persistence:**
  1. Missing `profiles.json` (`ENOENT`) is treated as an empty store (`exists: false`, `profiles: {}`) and never creates files on read-only operations (`list`, `match`).
  2. Existing `profiles.json` must parse as an object with `schemaVersion: 1` and a plain `profiles` object; every stored profile entry is validated by reconstructing a synthetic config (`buildDraftConfigFromPreferences(entry.preferences)`) through `validateConfig` from `schema.mjs` (enforcing schema rules, multi-spine precedence, and secret-token rejection). Corrupted JSON or invalid profile entries return structured validation errors (exiting `1` on CLI calls) rather than silently discarding user data.
  3. Writes create parent directories with `{ recursive: true, mode: 0o700 }`, write to a temporary sibling file `<profilesPath>.<pid>.<timestamp>.tmp` with `{ encoding: 'utf8', mode: 0o600 }`, and atomically `fs.renameSync` onto `<profilesPath>`.

### 2. Portable Slice Extraction, Repo Adaptation, and Canonical Matching (`profiles.mjs`)

- **Extracting preferences (`extractPortablePreferences(config)`):**
  1. Runs `validateConfig(config)` first; throws if invalid.
  2. From `validated = validation.value`, constructs `preferences`:
     1. `harnesses`: `[...validated.harnesses]`
     2. `customHarnesses`: `structuredClone(validated.customHarnesses)`
     3. `sdlc`: `{ ...structuredClone(validated.sdlc), autonomy: { askFirst: [...validated.sdlc.autonomy.askFirst], never: [...validated.sdlc.autonomy.never] } }` (omitting `autonomy.protectedPaths`).
     4. `providers`: `structuredClone(validated.providers)` (retaining `issues.projectHint` as an optional starting value for `draft` and preserving any normalized provider flags).
     5. `skills`: `{ packs: validated.skills.packs.map(stripPackRuntimeFields), spinePrecedence: structuredClone(validated.skills.spinePrecedence) }`, where `stripPackRuntimeFields` keeps `{ source, url, kind }` plus optional `includePaths` / `excludePaths` arrays when present on the normalized pack, and strips `installedDirs`, `commitSha`, and `installedAt`.
- **Adapting preferences to an inspected repository (`adaptPreferencesForInspection(preferences, inspection)`):**
  1. Clones `preferences` and checks `sdlc.e2eTool` against `inspection`:
     1. If `preferences.sdlc.e2eTool === 'playwright'` and `!inspection.hasPlaywright && !inspection.hasFrontendUi`, sets `sdlc.e2eTool = 'none'` and records adaptation `{ field: 'sdlc.e2eTool', from: 'playwright', to: 'none', reason: 'No Playwright or frontend UI detected in repository.' }`.
     2. If `preferences.sdlc.e2eTool === 'none'` and `inspection.hasPlaywright === true`, sets `sdlc.e2eTool = 'playwright'` and records adaptation `{ field: 'sdlc.e2eTool', from: 'none', to: 'playwright', reason: 'Playwright detected in repository.' }`.
     3. Any other `e2eTool` value (such as `'cypress'`) or matching surface is left unchanged.
  2. Returns `{ preferences: adaptedPreferences, adaptations }`.
- **Building a repository draft config (`draftConfigFromProfile({ profile, inspection })`):**
  1. Runs `adaptPreferencesForInspection(profile.preferences, inspection)`.
  2. Builds a complete config object combining:
     1. `schemaVersion: 1`, `reporigVersion: REPORIG_VERSION`
     2. `project`: `{ name: inspection.projectName, description: '', packageManager: inspection.packageManager, commands: structuredClone(inspection.commands) }`
     3. `harnesses`, `customHarnesses` from adapted preferences
     4. `sdlc`: `{ ...adapted.sdlc, autonomy: { ...adapted.sdlc.autonomy, protectedPaths: [] } }`
     5. `providers`: `structuredClone(adapted.providers)`
     6. `skills`: `{ packs: adapted.skills.packs.map((p) => ({ ...p, installedDirs: [], commitSha: null, installedAt: null })), spinePrecedence: structuredClone(adapted.skills.spinePrecedence) }`
  3. Passes the assembled config through `validateConfig` and returns `{ config: validation.value, adaptations, confirmationsNeeded }` where `confirmationsNeeded` includes `'providers.issues.projectHint'` whenever `validation.value.providers.issues.id !== 'none'` and `(validation.value.providers.issues.id === 'linear' || validation.value.providers.issues.projectHint !== null)`.
- **Canonical equality (`arePreferencesIdentical(candidatePreferences, storedPreferences, inspection = null)`):**
  1. `canonicalizePreferences(prefs)` produces a deterministic comparable structure where:
     1. `harnesses` is deduplicated and sorted lexicographically.
     2. `customHarnesses` is sorted by `name` then `id` then `notes`.
     3. `sdlc.autonomy.askFirst` and `sdlc.autonomy.never` are deduplicated and sorted lexicographically (`protectedPaths` is absent).
     4. `providers.issues.projectHint` is normalized to `null` so repository-specific Linear/Jira project hints never prevent an identical workflow match across repositories.
     5. `skills.packs` is sorted by `source` (then `url`, `kind`), with optional `includePaths` / `excludePaths` arrays sorted if present, and runtime lock fields absent.
     6. All object keys are serialized in deterministic order.
  2. Compares `canonicalizePreferences(candidatePreferences)` against `canonicalizePreferences(storedPreferences)`.
  3. When `inspection` is provided (`--cwd <repo>`), also compares `canonicalizePreferences(candidatePreferences)` against `canonicalizePreferences(adaptPreferencesForInspection(storedPreferences, inspection).preferences)`, returning `true` if either matches.

### 3. CLI Subcommand (`skills/reporig/scripts/cli.mjs`)

Add `'profiles'` to `SUBCOMMANDS` in `cli.mjs`:

```bash
node <skill-dir>/scripts/cli.mjs profiles <action> [flags]
```

Supported actions (also accepting `--action <action>` if passed without a positional action):

1. **`list`:** `cli.mjs profiles list [--profiles-file <path>]`
   1. Returns `{ ok: true, profilesPath, exists, profiles: [{ name, savedAt, summary, preferences }] }` sorted by `name`, where `summary` exposes `{ preset, prGate, harnesses, providers: { source: id, issues: id, ci: id, specs: id }, skillPacks: [source, ...] }` for concise display in Setup Mode.
2. **`draft`:** `cli.mjs profiles draft --name <name> --cwd <repo> [--profiles-file <path>]`
   1. Inspects `<repo>`, applies profile `<name>`, and returns `{ ok: true, profileName, profilesPath, adaptations, confirmationsNeeded, config }`. Exits `1` if `<name>` does not exist or `<repo>` is missing.
3. **`match`:** `cli.mjs profiles match --config <path> [--cwd <repo>] [--profiles-file <path>]`
   1. Validates `<path>`, compares its portable preferences against all saved profiles (with repo adaptation when `--cwd <repo>` is supplied), and returns `{ ok: true, profilesPath, matched: boolean, matchedProfile: string | null, matchedProfiles: string[], profileCount: number }`.
4. **`save`:** `cli.mjs profiles save --name <name> --config <path> [--overwrite] [--profiles-file <path>]`
   1. Validates `<name>` and `<path>`, extracts portable preferences, refuses to clobber an existing `<name>` unless `--overwrite` is passed, atomically writes `profiles.json`, and returns `{ ok: true, profilesPath, overwritten: boolean, profile: { name, savedAt, summary, preferences } }`.
5. **`delete`:** `cli.mjs profiles delete --name <name> [--profiles-file <path>]`
   1. Deletes `<name>` from `profiles.json` (exiting `1` if missing) and returns `{ ok: true, profilesPath, deleted: name, remainingProfiles: string[] }`.

### 4. Skill Playbook, Ignore Rules, Documentation, and Tests

- **`.gitignore`:**
  1. Add `.worktrees/` to repository `.gitignore` so local git worktrees stay ignored cleanly.
- **`skills/reporig/SKILL.md`:**
  1. In **Setup Mode**, right after `inspect`:
     1. Run `node <skill-dir>/scripts/cli.mjs profiles list`. Clarify that reading and writing `reporig`'s own `profiles.json` via `cli.mjs profiles` is standard, whereas scanning third-party home directories (`~/.claude/`, `~/.gemini/`, `~/.agents/`, `~/.codex/`, `~/.cursor/`) still requires explicit user opt-in.
     2. When one or more saved profiles exist (`profiles.length > 0`), give the user the choice to apply any saved profile (displaying each profile's `name` and `summary`) or run the setup questionnaire.
     3. If the user picks a saved profile: run `node <skill-dir>/scripts/cli.mjs profiles draft --name <name> --cwd <repo>`, mention any `adaptations`, ask to confirm, update, or clear `providers.issues.projectHint` when listed in `confirmationsNeeded`, populate a concise `project.description`, write `<draft-json>` outside `<repo>/.agents/reporig.json`, and proceed directly to **Stage 4** (`validate` -> `apply --dry-run` -> `apply`).
     4. If `profiles` is empty or the user picks the questionnaire: proceed through the Optional Local Scan and Stages 1 to 4.
  2. At the end of **Stage 4** (after `cli.mjs apply` succeeds in interactive Setup Mode):
     1. Run `node <skill-dir>/scripts/cli.mjs profiles match --config <repo>/.agents/reporig.json --cwd <repo>`.
     2. Only if `matched` is `false`, ask whether the user wants to save these preferences as a named profile and, if accepted, run `node <skill-dir>/scripts/cli.mjs profiles save --name <name> --config <repo>/.agents/reporig.json` (confirming before `--overwrite` if `<name>` already exists).
     3. In non-interactive / autonomous runs, skip interactive profile prompts unless explicitly requested by the caller.
  3. Add anti-rationalization guidance against skipping `profiles match` before offering to save or hand-editing `~/.config/reporig/profiles.json` instead of calling `cli.mjs profiles`.
- **`README.md`:**
  1. Document saved preference profiles (`~/.config/reporig/profiles.json` / `$XDG_CONFIG_HOME/reporig/profiles.json`) in the Setup Mode overview and add `profiles` to the Deterministic Engine CLI Reference table.
- **Test Suites (`tests/`):**
  1. `tests/profiles.test.mjs`: Unit tests covering XDG/macOS/Linux/Windows/`REPORIG_PROFILES_PATH`/`--profiles-file` path resolution, profile name validation (including `__proto__` safety), portable preference extraction (`protectedPaths` and lock SHAs stripped), `projectHint` match normalization, `e2eTool` repo adaptations in both directions (`playwright` -> `none` on CLI repos and `none` -> `playwright` on Playwright repos) without false-positive mismatch, secret-token rejection, overwrite protection, delete, corrupted `profiles.json` error handling, and prose hygiene (zero em dashes / spaced hyphens).
  2. `tests/cli-e2e.test.mjs`: End-to-end CLI flow covering `profiles list` (empty) -> setup + `apply` -> `profiles match` (`matched: false`) -> `profiles save` -> `profiles match` (`matched: true`) -> second repo `profiles draft` + `apply --skip-skills` -> `profiles match --cwd <repo2>` (`matched: true` even when `e2eTool` adapts and `projectHint` changes) -> modified config `profiles match` (`matched: false`) -> `profiles delete`, plus repo-purity check confirming `inspect` and `apply` never touch `REPORIG_PROFILES_PATH`.
  3. `tests/skill-compliance.test.mjs`: Verify `SKILL.md` and `README.md` reference `profiles` via `node <skill-dir>/scripts/cli.mjs profiles`, cover Setup Mode profile selection and post-setup match-gated saving, and pass all prose and secret hygiene checks.

## Builder Calls (For Review)

1. **Storage path and format:** `$XDG_CONFIG_HOME/reporig/profiles.json` defaulting to `~/.config/reporig/profiles.json` on macOS/Linux (and `%APPDATA%\reporig\profiles.json` on Windows), written atomically with `0o600` file permissions in JSON rather than XML.
2. **`projectHint` handling in matching vs drafting:** `providers.issues.projectHint` is stored on the profile as a suggested starting value when drafting (`confirmationsNeeded`), and normalized to `null` during `profiles match` so changing the Linear/Jira project name per repository never triggers a false prompt to save another profile.
3. **Two-way `e2eTool` adaptation without false mismatch:** `profiles draft` adapts `'playwright'` -> `'none'` on repos with neither Playwright nor frontend UI and `'none'` -> `'playwright'` on repos with Playwright detected, and `profiles match --cwd <repo>` checks both raw and repo-adapted preferences so applying a profile across web and CLI repos still counts as an identical match.
4. **Overwrite safety and Update Mode scope:** `profiles save` requires explicit `--overwrite` to replace an existing profile name, and automatic post-setup save prompts run only in interactive Setup Mode (including `/reporig reset`), not during routine Update Mode skill checks.

## What Is Left to the Builder

- Internal helper decomposition inside `skills/reporig/scripts/profiles.mjs` and exact temp-file suffix formatting for atomic writes.
- Exact wording of CLI error messages for invalid flags, missing profile names, or corrupted `profiles.json`, provided structured JSON `{ ok: false, error, errors? }` and exit code `1` match `cli.mjs` conventions.
