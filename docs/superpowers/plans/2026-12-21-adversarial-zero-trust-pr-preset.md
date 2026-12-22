# Adversarial Zero-Trust PR Variant Preset and `pr-green-then-test` Gate Implementation Plan (`TJ-2354`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `pr-green-then-test` as a built-in PR gate and `adversarial-zero-trust-pr` as a built-in SDLC preset variant across the reporig engine, playbook, docs, landing site, and test suite.

**Architecture:** Extend the catalog source of truth (`catalog.mjs`) with the new `PR_GATES` entry and `SDLC_PRESETS` variant, add dedicated Rule 7 rendering in `render-agents-md.mjs`, update Stage 2 documentation and `AutonomyGates.astro` to reflect all 5 presets and 5 PR gates dynamically, and verify behavior with black-box spec tests via `testbotpro` plus the existing Node test suite.

**Tech Stack:** Node.js 20+ native ESM (`node:test`), Astro static site (`site/`), zero runtime npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-21-adversarial-zero-trust-pr-preset-design.md`

## Global Constraints

- Node.js 20+ native ESM (`"type": "module"`) with zero external npm runtime dependencies.
- Keep `schemaVersion: 1` and preserve backward compatibility for existing configs (`adversarial-zero-trust` keeps `prGate: 'pr-with-test-plan'`).
- Neutral, tool-agnostic built-in preset and PR gate prose (no hardcoded review bot names like `roborev`).
- Managed `AGENTS.md` block must stay `<= 85` lines and `<= 16,000` bytes across every preset and PR gate combination.
- Zero em dashes (`\u2014`), zero spaced hyphens (`/\x20--?\x20/`), and zero secret tokens across all files.
- Do not edit protected path `skills/reporig/scripts/templates/`.

## Review Focus

1. Custom `mergeGate` strings ending with a trailing period (`"Two approvals before merge."`) combined with `pr-green-then-test` must not render double periods (`..`) in Rule 7.
2. Non-GitHub source providers (`gitlab`, `bitbucket`, `git-only`, `custom`) and non-CI providers (`none`, `local-only`) combined with `pr-green-then-test` must render the correct PR channel and omit redundant CI confirmation sentences cleanly.
3. `pr-green-then-test` must NOT append the `local-test-before-pr` human sign-off bullet to `## Autonomy boundaries` (`Ask first`), because opening the PR and fixing checks until green is autonomous.
4. `cli.mjs preset --id adversarial-zero-trust-pr --cwd <repo>` on a pure backend/CLI repository (no frontend UI, no Playwright) must adapt `e2eTool` to `'none'` while preserving `preset: 'adversarial-zero-trust-pr'` and `prGate: 'pr-green-then-test'`.
5. `profiles` round-trip (`save`, `list`, `draft`, `match`) must preserve `preset: 'adversarial-zero-trust-pr'` and `prGate: 'pr-green-then-test'` without matching an `adversarial-zero-trust` + `pr-with-test-plan` profile as identical.

---

### Task 1: Add `pr-green-then-test` and `adversarial-zero-trust-pr` to `catalog.mjs`

**Files:**
- Modify: `skills/reporig/scripts/catalog.mjs`
- Test: `tests/schema.test.mjs`, `tests/profiles.test.mjs`, `tests/cli-e2e.test.mjs`

**Interfaces:**
- Produces:
  1. `PR_GATES` including `'pr-green-then-test'`
  2. `SDLC_PRESETS['adversarial-zero-trust-pr']` with `prGate: 'pr-green-then-test'`, `prGateCustom: null`, `intentPlanning: 'spec-and-plan'`, `verificationOracle: 'adversarial-spec-oracle'`, `e2eTool: 'playwright'`, `commitCadence: 'per-task'`, `pushCadence: 'when-all-tasks-complete'`, `mergeGate: 'explicit-user-approval'`, `issueCadence: 'all-work'`, `autonomy: FULL_AUTONOMY_BOUNDARIES`, `writingStyle: { plainEnglish: true, noEmDashes: false }`

- [ ] **Step 1: Update `PR_GATES` and `SDLC_PRESETS` in `skills/reporig/scripts/catalog.mjs`**
  Add `'pr-green-then-test'` after `'pr-with-test-plan'` in `PR_GATES`, and add `'adversarial-zero-trust-pr'` immediately after `'adversarial-zero-trust'` in `SDLC_PRESETS` using the exact values from the spec.
- [ ] **Step 2: Update and add catalog, schema, profile, and CLI preset tests**
  Update `tests/schema.test.mjs` preset key assertion to expect all 5 presets (`['adversarial-zero-trust', 'adversarial-zero-trust-pr', 'spec-driven', 'test-driven', 'lightweight']`), verify `PR_GATES` includes `'pr-green-then-test'`, verify `buildConfigFromPreset('adversarial-zero-trust-pr')` and `validateConfig` accept it, verify `adversarial-zero-trust` stays on `pr-with-test-plan`, verify `profiles` save/draft/match round-trip in `tests/profiles.test.mjs` (Review Focus #5), and verify `cli.mjs preset --id adversarial-zero-trust-pr` adapts `e2eTool` on backend repos in `tests/cli-e2e.test.mjs` (Review Focus #4).
- [ ] **Step 3: Run targeted tests**
  Run: `node --test tests/schema.test.mjs tests/profiles.test.mjs tests/cli-e2e.test.mjs`
  Expected: PASS.
- [ ] **Step 4: Commit**
  `git commit -m "feat(catalog): add pr-green-then-test PR gate and adversarial-zero-trust-pr preset (TJ-2354)"`

---

### Task 2: Render `pr-green-then-test` in `AGENTS.md` Rule 7

**Files:**
- Modify: `skills/reporig/scripts/render-agents-md.mjs`
- Test: `tests/render-agents-md.test.mjs`

**Interfaces:**
- Consumes: `PR_GATES` and `SDLC_PRESETS['adversarial-zero-trust-pr']` from Task 1.
- Produces: Deterministic Rule 7 rendering in `renderManagedBlock(config)` and `applyAgentsMd(...)` for `sdlc.prGate === 'pr-green-then-test'`.

- [ ] **Step 1: Implement `sdlc.prGate === 'pr-green-then-test'` branch in `buildWorkflowRulesSection` in `skills/reporig/scripts/render-agents-md.mjs`**
  Render Rule 7 verbatim per spec:
  `7. **PR and merge gate:** Push the feature branch and open a PR ${prChannel} with step-by-step verification instructions in the description, wait for CI and automated PR review checks, fix any reported issues until all checks are green, then stop and notify the user for testing before merge; ${mergeText}.${ciCheckClause}`
  Confirm `buildAutonomySection` does not append the `local-test-before-pr` ask-first item for `pr-green-then-test`.
- [ ] **Step 2: Add black-box spec tests in `tests/render-agents-md.test.mjs` (and run `testbotpro` verification)**
  Verify:
  1. `pr-green-then-test` renders the full push, open PR, wait for CI and automated PR review checks, fix until green, notify user to test before merge, and merge gate sequence.
  2. Adapts across `source` providers (`github`, `gitlab`, `bitbucket`, `git-only`, `custom`) and `ci` providers (`github-actions`, `gitlab-ci`, `local-only`, `none`) (Review Focus #2).
  3. Custom `mergeGate` ending in `.` produces zero `..` sequences (Review Focus #1).
  4. `## Autonomy boundaries` omits the `local-test-before-pr` sign-off bullet for `pr-green-then-test` (Review Focus #3).
  5. Managed block stays `<= 85` lines with zero em dashes and zero spaced hyphens across all 5 presets x 5 PR gates.
- [ ] **Step 3: Run tests**
  Run: `node --test tests/render-agents-md.test.mjs`
  Expected: PASS.
- [ ] **Step 4: Commit**
  `git commit -m "feat(render): render pr-green-then-test workflow rule in AGENTS.md (TJ-2354)"`

---

### Task 3: Update `SKILL.md`, `README.md`, landing site, compliance tests, and dogfooded vendored skill

**Files:**
- Modify: `skills/reporig/SKILL.md`
- Modify: `README.md`
- Modify: `site/src/components/AutonomyGates.astro`
- Modify: `tests/skill-compliance.test.mjs`
- Modify: `tests/landing-site.test.mjs`
- Sync: `.agents/skills/reporig/*`

**Interfaces:**
- Consumes: `SDLC_PRESETS` and `PR_GATES` from Task 1, `PRESET_IDS` from `site/src/data/reporig-meta.mjs`.

- [ ] **Step 1: Update `skills/reporig/SKILL.md` Stage 2, Anti-Rationalization Table, and Red Flags**
  1. List all 5 presets (adding `adversarial-zero-trust-pr` directly after `adversarial-zero-trust`).
  2. Document all 5 `sdlc.prGate` options (adding `pr-green-then-test`).
  3. Specify that selecting `adversarial-zero-trust-pr` resolves `sdlc.prGate` to `pr-green-then-test` in one step without re-asking the PR gate question (still editable in Step 3 overrides), while all other presets require explicit PR gate confirmation.
- [ ] **Step 2: Update `README.md` Stage 2 summary**
  List all 5 presets and all 5 PR gates, noting `adversarial-zero-trust-pr` sets `pr-green-then-test` automatically.
- [ ] **Step 3: Update `site/src/components/AutonomyGates.astro`**
  Import `PRESET_IDS` from `../data/reporig-meta.mjs`, update the copy to five SDLC presets and render the preset list and `.oracle-badges` `<span>` elements dynamically from `PRESET_IDS`.
- [ ] **Step 4: Update `tests/skill-compliance.test.mjs` and `tests/landing-site.test.mjs`**
  1. Assert Stage 2 documents `adversarial-zero-trust-pr` one-step `pr-green-then-test` behavior while keeping explicit PR gate confirmation for other presets.
  2. Add the new spec and plan files to the prose and secret hygiene check in `tests/skill-compliance.test.mjs`.
  3. Assert built `site/dist/index.html` and `site/dist/index.md` include `adversarial-zero-trust-pr` and all `PRESET_IDS`.
- [ ] **Step 5: Sync self-vendored `.agents/skills/reporig/`**
  Run `node skills/reporig/scripts/cli.mjs update-skills --cwd . --packs timothyjordan/reporig --self-url none` (preserving `metadata.internal: true` on `.agents/skills/reporig/SKILL.md` and leaving `.agents/reporig.json` custom `roborev` gate unchanged).
- [ ] **Step 6: Run full site build and test suite**
  Run: `npm run build && REQUIRE_SITE_DIST=1 npm test`
  Expected: PASS with zero failures and zero skipped site tests.
- [ ] **Step 7: Commit**
  `git commit -m "docs(skill,site): document adversarial-zero-trust-pr preset, pr-green-then-test gate, and sync vendored skill (TJ-2354)"`
