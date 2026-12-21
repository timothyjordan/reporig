# Adversarial Zero-Trust PR Variant Preset and `pr-green-then-test` Gate (`TJ-2354`)

## Intent and Why

During `/reporig` Stage 2 setup, users who want an Adversarial Zero-Trust workflow where the coding agent opens a PR, waits for CI and automated PR review checks, fixes any reported issues until all checks are green, and only then notifies the user to test before merge currently have no built-in preset or PR gate for that flow. None of the existing `PR_GATES` values (`pr-with-test-plan`, `local-test-before-pr`, `direct-or-fast`, `custom`) encode the wait-and-fix-until-green loop, forcing repeated custom write-in overrides at the SDLC preset prompt.

This design adds `pr-green-then-test` as a first-class, tool-agnostic PR gate available to any preset, and adds `adversarial-zero-trust-pr` as a built-in SDLC preset variant listed directly after `adversarial-zero-trust` that selects `pr-green-then-test` in one step.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Add `'pr-green-then-test'` to `PR_GATES` in `skills/reporig/scripts/catalog.mjs`.
  2. Add `'adversarial-zero-trust-pr'` to `SDLC_PRESETS` in `skills/reporig/scripts/catalog.mjs` directly after `'adversarial-zero-trust'`, inheriting all Adversarial Zero-Trust workflow rules and autonomy boundaries with `prGate: 'pr-green-then-test'`.
  3. Render `sdlc.prGate === 'pr-green-then-test'` cleanly in `AGENTS.md` Rule 7 (`PR and merge gate`) in `skills/reporig/scripts/render-agents-md.mjs`, adapting the PR channel and CI check clause to the configured providers while staying within the `<= 85` managed line budget.
  4. Update `skills/reporig/SKILL.md` Stage 2 so `adversarial-zero-trust-pr` and `pr-green-then-test` are documented neutrally, and picking `adversarial-zero-trust-pr` resolves `sdlc.prGate` to `pr-green-then-test` without re-asking the PR gate question (while remaining editable in the optional overrides step, and keeping the mandatory PR gate prompt for the other 4 presets).
  5. Update `README.md`, `site/src/components/AutonomyGates.astro` (rendering preset badges and copy dynamically from `PRESET_IDS`), and the self-vendored `.agents/skills/reporig/` copy in this repository.
- **Non-Goals:**
  1. Changing the existing `adversarial-zero-trust` preset (`prGate` remains `'pr-with-test-plan'`) so existing configs, tests, and saved user profiles remain backward-compatible.
  2. Hardcoding any specific PR review bot name (such as `roborev`) into neutral built-in preset or PR gate wording.
  3. Changing this repository's own `.agents/reporig.json` custom `roborev` PR gate.
  4. Modifying protected `skills/reporig/scripts/templates/` files.
- **Anti-Goals:**
  1. Adding `pr-green-then-test` to `buildAutonomySection` `askFirst` items (unlike `local-test-before-pr`, `pr-green-then-test` explicitly authorizes the agent to open a PR and iterate on CI and review checks autonomously before notifying the user to test and approve merge).
  2. Introducing em dashes, spaced hyphen punctuation, or duplicated periods (`..`) in rendered `AGENTS.md` prose or docs.

## Constraints

- **Runtime and dependencies:** Node.js 20+ native ESM (`"type": "module"`) and `git` CLI with zero external npm runtime dependencies.
- **Schema compatibility:** `schemaVersion` remains `1`. All existing `.agents/reporig.json` files and `~/.config/reporig/profiles.json` entries continue to validate unchanged.
- **Neutral defaults:** Preset and PR gate text must remain tool-agnostic (referencing "CI and automated PR review checks", never personal or repo-specific review bots).
- **Managed `AGENTS.md` budget:** Rendered managed block remains deterministic and within `<= 85` managed lines and `<= 16,000` bytes across every `preset x prGate` combination.
- **Prose and secret hygiene:** Zero em dashes (`\u2014`), zero spaced hyphens (`/\x20--?\x20/`), and zero secret tokens across scripts, docs, skills, specs, plans, site copy, and tests.
- **Protected paths:** Do not edit `skills/reporig/scripts/templates/`.

## Approaches Considered

1. **Add `pr-green-then-test` PR gate only (keep 4 presets):** Lets users pick the loop at Stage 2 Step 2, but still forces a two-step selection or write-in at the preset prompt when choosing Adversarial Zero-Trust.
2. **Add `adversarial-zero-trust-pr` preset using `prGate: 'custom'`:** Avoids adding a `PR_GATES` enum value, but leaks custom boilerplate into `prGateCustom` and prevents `spec-driven` or `test-driven` users from picking the same gate cleanly.
3. **Add both `pr-green-then-test` in `PR_GATES` and `adversarial-zero-trust-pr` in `SDLC_PRESETS` (selected and approved):** Gives Adversarial Zero-Trust users a single-step Stage 2 choice (`adversarial-zero-trust-pr`) while making `pr-green-then-test` reusable across every preset and cleanly serializable in `.agents/reporig.json` and saved profiles.

## Detailed Technical Specification

### 1. Catalog (`skills/reporig/scripts/catalog.mjs`)

1. Update `PR_GATES` to:
   ```js
   export const PR_GATES = [
     'pr-with-test-plan',
     'pr-green-then-test',
     'local-test-before-pr',
     'direct-or-fast',
     'custom',
   ];
   ```
2. Add `'adversarial-zero-trust-pr'` to `SDLC_PRESETS` immediately after `'adversarial-zero-trust'`:
   1. `id`: `'adversarial-zero-trust-pr'`
   2. `label`: `'Adversarial Zero-Trust (PR Green Then Test)'`
   3. `description`: `'Written spec and plan before non-trivial code, black-box spec test oracle, strict 3-tier autonomy gates, full issue lifecycle, and PR-green-then-test gate (open PR, fix CI and review feedback until green, then notify user to test).'`
   4. `intentPlanning`: `'spec-and-plan'`
   5. `verificationOracle`: `'adversarial-spec-oracle'`
   6. `e2eTool`: `'playwright'`
   7. `commitCadence`: `'per-task'`
   8. `pushCadence`: `'when-all-tasks-complete'`
   9. `prGate`: `'pr-green-then-test'`
   10. `prGateCustom`: `null`
   11. `mergeGate`: `'explicit-user-approval'`
   12. `issueCadence`: `'all-work'`
   13. `autonomy`: `FULL_AUTONOMY_BOUNDARIES`
   14. `writingStyle`: `{ plainEnglish: true, noEmDashes: false }`

### 2. Schema, CLI `preset`, and Profiles

- `skills/reporig/scripts/schema.mjs` reads `SDLC_PRESETS` and `PR_GATES` dynamically from `catalog.mjs`:
  1. `buildConfigFromPreset('adversarial-zero-trust-pr', overrides)` produces a schema-valid config with `sdlc.preset === 'adversarial-zero-trust-pr'`, `sdlc.prGate === 'pr-green-then-test'`, and `sdlc.prGateCustom === null`.
  2. `validateConfig` accepts `sdlc.preset: 'adversarial-zero-trust-pr'` and `sdlc.prGate: 'pr-green-then-test'` (with `prGateCustom: null` or omitted), while continuing to reject unknown presets or PR gates.
- `cli.mjs preset --id adversarial-zero-trust-pr --cwd <repo>` emits a valid starter config with `e2eTool` adapted from repository signals (`'playwright'` when Playwright or frontend UI is detected, `'none'` for pure backend/CLI repos) and `sdlc.prGate === 'pr-green-then-test'`.
- `profiles.mjs` preserves `sdlc.preset: 'adversarial-zero-trust-pr'` and `sdlc.prGate: 'pr-green-then-test'` across `save`, `list`, `draft`, and `match`.

### 3. `AGENTS.md` Renderer (`skills/reporig/scripts/render-agents-md.mjs`)

1. In `buildWorkflowRulesSection(cfg, flags)`:
   1. Rule 2 (**Branching**): Uses the standard focused feature branch rule (identical to `pr-with-test-plan` and `local-test-before-pr`).
   2. Rule 7 (**PR and merge gate**): Add an explicit branch for `sdlc.prGate === 'pr-green-then-test'`:
      ```js
      `7. **PR and merge gate:** Push the feature branch and open a PR ${prChannel} with step-by-step verification instructions in the description, ${reviewWaitClause}, then stop and notify the user for testing before merge; ${mergeText}.${ciCheckClause}`
      ```
      Where `prChannel` comes from `describePrChannel(providers.source)`, `mergeText` comes from `mergeMap[sdlc.mergeGate] ?? stripTrailingPeriod(sdlc.mergeGate)` (preventing `..` on custom `mergeGate` values ending in `.`), `reviewWaitClause` is `'wait for CI and automated PR review checks, fix any reported issues until all checks are green'` when `providers.ci.id` is neither `'none'` nor `'local-only'` and `'wait for any automated PR review checks, fix any reported issues until checks are green'` when `providers.ci.id` is `'none'` or `'local-only'`, and `ciCheckClause` appends ` Confirm ${describeCiProvider(providers.ci)} checks pass.` when remote CI is configured.
2. In `buildAutonomySection(cfg)`:
   1. Do **not** append the `local-test-before-pr` sign-off bullet for `pr-green-then-test`.

### 4. Playbook, Docs, Landing Site, and Dogfood Sync

1. **`skills/reporig/SKILL.md`:**
   1. Stage 2 Step 1: List all 5 presets, with `adversarial-zero-trust-pr` directly after `adversarial-zero-trust`.
   2. Stage 2 Step 2: Document all 5 `sdlc.prGate` choices (including `pr-green-then-test`), and state clearly that selecting `adversarial-zero-trust-pr` resolves `sdlc.prGate` to `pr-green-then-test` in one step (no redundant PR gate prompt unless the user requests overrides in Step 3), while all other presets still require explicit PR gate confirmation.
   3. Anti-Rationalization Table and Red Flags: Align the `prGate` confirmation reminder with the one-step exception for `adversarial-zero-trust-pr`.
2. **`README.md`:**
   1. Update Stage 2 summary to list all 5 presets and all 5 PR gates (noting `adversarial-zero-trust-pr` sets `pr-green-then-test` automatically).
3. **`site/src/components/AutonomyGates.astro`:**
   1. Import `PRESET_IDS` from `../data/reporig-meta.mjs` and render the preset list and badges dynamically from `PRESET_IDS` so all 5 presets appear on `reporig.dev` (matching `/index.md`, which already reads `PRESET_IDS`).
4. **Self-vendored dogfood sync (`.agents/skills/reporig/`):**
   1. Refresh `.agents/skills/reporig/` from local `skills/reporig/` via `cli.mjs` so the repo's vendored copy stays aligned with published `skills/reporig/` while preserving `metadata.internal: true` on `.agents/skills/reporig/SKILL.md`.
