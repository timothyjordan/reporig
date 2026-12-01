# Reporig Self-Update and Playbook Reload Implementation Plan

Spec: `docs/superpowers/specs/2026-11-30-reporig-self-update-reload-design.md`

## Tasks

### Task 1: Add failing compliance test assertions for self-update and SKILL.md reload

- File: `tests/skill-compliance.test.mjs`
- Add assertions in the Update Mode compliance suite requiring:
  1. Step 1 refreshes `timothyjordan/reporig` first (without pausing to ask before self-updating on active update runs, while respecting read-only update checks).
  2. Step 1 instructs re-reading `<repo>/.agents/skills/reporig/SKILL.md` and continuing from Step 2 with the updated `<skill-dir>`.
  3. The Anti-Rationalization Table covers re-reading `SKILL.md` after self-updating.
- Run `node --test tests/skill-compliance.test.mjs` to confirm the new assertions fail before editing `SKILL.md`.

### Task 2: Update `skills/reporig/SKILL.md` and sync `.agents/skills/reporig/SKILL.md`

- Files: `skills/reporig/SKILL.md`, `.agents/skills/reporig/SKILL.md`
- Rewrite Update Mode Step 1 to immediately self-update `timothyjordan/reporig` when `hasUpdate: true` (outside read-only checks), handle unreachable-remote errors cleanly, set `<skill-dir>` to `<repo>/.agents/skills/reporig`, re-read `<repo>/.agents/skills/reporig/SKILL.md`, and continue from Step 2.
- Update the Anti-Rationalization Table entry for self-updating to include re-reading `SKILL.md`.
- Remove the duplicate `ack-upgrades` block in Update Mode Step 3.
- Copy `skills/reporig/SKILL.md` to `.agents/skills/reporig/SKILL.md` so the dogfooded copy stays in sync.

### Task 3: Verify full test suite and commit

- Run `npm test` and confirm all tests pass.
- Verify `diff -u skills/reporig/SKILL.md .agents/skills/reporig/SKILL.md` is empty.
- Commit atomically on `feat/reporig-self-update-reload` and push the branch with local test instructions.
