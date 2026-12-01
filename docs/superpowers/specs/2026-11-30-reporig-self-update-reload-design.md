# Reporig Self-Update and Playbook Reload Design

## Problem

When a user runs `/reporig update` in a repository with a vendored `.agents/skills/reporig` copy, Update Mode Step 1 currently:

1. Pauses to ask the user before refreshing `.agents/skills/reporig`, even though the user explicitly asked to update.
2. Switches `<skill-dir>` to `<repo>/.agents/skills/reporig` for subsequent `cli.mjs` commands, but does not instruct the agent to re-read `<repo>/.agents/skills/reporig/SKILL.md`. If an upstream release changed the Update Mode playbook itself (not only `cli.mjs`), the agent keeps following the stale `SKILL.md` already loaded in context.

## Goal

Make `/reporig update` deterministically refresh an outdated vendored `reporig` skill first, reload the newly fetched `SKILL.md`, and run the rest of the update flow using the latest playbook and CLI engine.

## Design

### 1. Update Mode Step 1 (`skills/reporig/SKILL.md`)

When `cli.mjs check-updates --cwd <repo>` returns an entry with `source === "timothyjordan/reporig"` and `hasUpdate: true` (and the invocation is not a read-only update check):

1. Refresh `.agents/skills/reporig` (and `.agents/skills/reporig-audit`) first without an extra confirmation prompt, via:
   ```bash
   node <skill-dir>/scripts/cli.mjs update-skills --cwd <repo> --packs timothyjordan/reporig
   ```
   Report the updated SHA (`currentSha` -> `remoteSha`) to the user. If the self-update fails because the remote is unreachable, report the error and ask whether to retry or continue with the currently installed version.
2. Set `<skill-dir>` to `<repo>/.agents/skills/reporig` and explicitly re-read `<repo>/.agents/skills/reporig/SKILL.md`.
3. Continue Update Mode from Step 2 onward using the newly loaded `SKILL.md` and updated `<skill-dir>` (without re-running the Step 1 self-update).

Read-only headless update checks remain non-mutating: they report pending `check-updates` and `check-upgrades` output without modifying `.agents/skills/reporig`.

### 2. Anti-Rationalization Table and Cleanup (`skills/reporig/SKILL.md`)

- Update the existing self-update row in the Anti-Rationalization Table to cover both refreshing `timothyjordan/reporig` first and re-reading `<repo>/.agents/skills/reporig/SKILL.md` before Step 2.
- Remove the duplicate `ack-upgrades` snippet in Update Mode Step 3 (lines 234-237).

### 3. Dogfood Sync and Compliance Tests

- Sync `.agents/skills/reporig/SKILL.md` with `skills/reporig/SKILL.md`.
- Add assertions in `tests/skill-compliance.test.mjs` verifying that Update Mode Step 1 self-updates `timothyjordan/reporig` first (without requiring a pre-update prompt on active update runs), instructs re-reading `<repo>/.agents/skills/reporig/SKILL.md`, switches `<skill-dir>`, and continues from Step 2.

## Verification

Run `npm test` and confirm all test suites pass, including the new `tests/skill-compliance.test.mjs` assertions and parity between `skills/reporig/SKILL.md` and `.agents/skills/reporig/SKILL.md`.
