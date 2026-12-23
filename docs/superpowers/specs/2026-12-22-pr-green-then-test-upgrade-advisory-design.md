# Update Mode Advisory for Custom Fix-Until-Green PR Gates (`TJ-2361`)

## Intent and Why

Repositories rigged before `pr-green-then-test` and `adversarial-zero-trust-pr` existed often encoded the "open PR, wait for CI/review checks, fix until green, then notify the user to test" workflow using `sdlc.prGate: "custom"` and a freeform `sdlc.prGateCustom` sentence. When maintainers run `/reporig` Update Mode on those repositories, `check-upgrades` currently ignores `sdlc.prGate === "custom"` and never offers migrating to the built-in core template wording.

This design adds a one-time `questionnaire` advisory (`2026-12-22-pr-green-then-test-custom-migration`) to `UPGRADE_ADVISORIES` in `skills/reporig/scripts/upgrades.mjs` that detects matching custom PR gate prose and lets the user adopt the built-in `pr-green-then-test` template (and `adversarial-zero-trust-pr` when currently on `adversarial-zero-trust`) or keep their custom wording without repeated prompts.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Export a deterministic, high-precision detector `matchesPrGreenThenTestCustomGate(prGateCustom)` from `skills/reporig/scripts/upgrades.mjs`.
  2. Add `2026-12-22-pr-green-then-test-custom-migration` to `UPGRADE_ADVISORIES` as a `questionnaire` item (`category: 'recommendation-change'`, `introducedIn: 'unreleased'`, `trackInEvaluated: true`).
  3. Offer switching to `adversarial-zero-trust-pr` + `pr-green-then-test` (recommended), switching only `prGate` to `pr-green-then-test`, or keeping the custom gate unchanged when the repo is currently on `adversarial-zero-trust`; for all other presets, offer switching `prGate` to `pr-green-then-test` (recommended) or keeping the custom gate unchanged.
  4. Clear `sdlc.prGateCustom` to `null` and trigger `requiresApply: true` (`requiresSkillSync: false`) whenever the user chooses a built-in migration option, while leaving `sdlc` untouched (`requiresApply: false`) when `keep-custom` is chosen.
  5. Document the advisory in `skills/reporig/SKILL.md`, sync `.agents/skills/reporig/`, and acknowledge the advisory in `timothyjordan/reporig/.agents/reporig.json` (preserving this repo's `roborev`-specific custom PR gate).
- **Non-Goals:**
  1. Auto-rewriting custom PR gates silently via a `veto` item (custom gates may intentionally name a repo-specific bot such as `roborev` or custom approvals, so explicit questionnaire selection is required).
  2. Flagging unrelated `prGate: "custom"` policies (such as reviewer count rules, draft PR architecture review rules, signed-commit policies, or local-test-only rules).
  3. Modifying protected `skills/reporig/scripts/templates/` files.
- **Anti-Goals:**
  1. Prompting on repositories that already use `pr-with-test-plan`, `pr-green-then-test`, `local-test-before-pr`, or `direct-or-fast`.
  2. Prompting more than once after the user answers (or acknowledges) the advisory, or nagging fresh repositories set up via `cli.mjs preset` (recorded automatically by `collectBaselineEvaluatedIds`).

## Constraints

- **Runtime and dependencies:** Node.js 20+ native ESM (`"type": "module"`) with zero external npm runtime dependencies.
- **Schema compatibility:** `schemaVersion` remains `1`.
- **Prose and secret hygiene:** Zero em dashes (`\u2014`), zero spaced hyphens (`/\x20--?\x20/`), and zero secret tokens across scripts, docs, skills, specs, plans, and tests.
- **Protected paths:** Do not edit `skills/reporig/scripts/templates/`.

## Approaches Considered

1. **Trigger on every `sdlc.prGate === 'custom'`:** Simple, but noisy for teams whose custom PR gate has nothing to do with a CI/review fix-until-green loop (e.g. "Two platform team reviewers before merge").
2. **Use a `veto` advisory that auto-replaces custom text on "yes":** Risky for repos that deliberately mention a specific review tool (like `roborev`) in `prGateCustom` and want to choose consciously.
3. **High-precision 3-signal heuristic + `questionnaire` advisory (selected):** Detects custom PR gates combining a PR/MR mention, a fix/resolve/iterate action verb, and a green/CI/checks/pipeline/automated-review target, and asks in questionnaire format with explicit keep-custom opt-out recorded in `evaluatedUpgrades`.

## Detailed Technical Specification

### 1. Heuristic Detector (`matchesPrGreenThenTestCustomGate`)

Export `matchesPrGreenThenTestCustomGate(prGateCustom)` from `skills/reporig/scripts/upgrades.mjs`:

1. Return `false` if `typeof prGateCustom !== 'string'` or `prGateCustom.trim().length === 0`.
2. Return `true` if and only if all 3 signals match:
   1. **PR or MR reference:** `/\b(?:pr|prs|mr|mrs|pull requests?|merge requests?)\b/i`
   2. **Fix, resolve, address, or iterate action verb (excluding noun phrases like `bug fix(es)` or `hot fix(es)`):** `/(?<!\bbug\s)(?<!\bhot\s)(?<!\bhot)\b(?:fix(?:es|ed|ing)?|resolv(?:e|es|ed|ing)|address(?:es|ed|ing)?|iterat(?:e|es|ed|ing)|repair(?:s|ed|ing)?|remediat(?:e|es|ed|ing))\b/i`
   3. **Green, CI, checks, pipeline, or automated review target:** `/\b(?:green|ci|checks?|pipelines?|roborev|automated\s+(?:pr\s+|code\s+)?reviews?)\b/i`

### 2. Upgrade Advisory (`2026-12-22-pr-green-then-test-custom-migration`)

Add entry to `UPGRADE_ADVISORIES` in `skills/reporig/scripts/upgrades.mjs`:

1. `id`: `'2026-12-22-pr-green-then-test-custom-migration'`
2. `kind`: `'questionnaire'`
3. `category`: `'recommendation-change'`
4. `introducedIn`: `'unreleased'`
5. `title`: `'Adopt built-in pr-green-then-test PR gate'`
6. `question`:
   1. When `config?.sdlc?.preset === 'adversarial-zero-trust'`: `'Your custom PR gate matches the built-in pr-green-then-test workflow. Switch to the built-in adversarial-zero-trust-pr preset and core template language?'`
   2. Otherwise: `'Your custom PR gate matches the built-in pr-green-then-test workflow. Switch to the built-in pr-green-then-test gate and core template language?'`
7. `rationale`: `'reporig now ships a built-in pr-green-then-test PR gate (and adversarial-zero-trust-pr preset) that renders provider-adapted Rule 7 prose for opening a PR, fixing CI and automated PR review checks until green, and notifying the user to test before merge.'`
8. `trackInEvaluated`: `true`
9. `appliesWhen`: `(config) => config?.sdlc?.prGate === 'custom' && matchesPrGreenThenTestCustomGate(config?.sdlc?.prGateCustom)`
10. `options(config)`:
    1. When `config?.sdlc?.preset === 'adversarial-zero-trust'`:
       1. `{ id: 'switch-to-preset-pr', label: 'Switch to adversarial-zero-trust-pr preset with built-in pr-green-then-test gate (Recommended)', recommended: true }`
       2. `{ id: 'switch-to-pr-gate', label: 'Keep adversarial-zero-trust preset and set sdlc.prGate to pr-green-then-test', recommended: false }`
       3. `{ id: 'keep-custom', label: 'Keep current custom PR gate unchanged', recommended: false }`
    2. Otherwise:
       1. `{ id: 'switch-to-pr-gate', label: 'Switch sdlc.prGate to built-in pr-green-then-test and clear prGateCustom (Recommended)', recommended: true }`
       2. `{ id: 'keep-custom', label: 'Keep current custom PR gate unchanged', recommended: false }`
11. `applyAnswer(draft, answerId)`:
    1. `'switch-to-preset-pr'`: sets `draft.sdlc.preset = 'adversarial-zero-trust-pr'`, `draft.sdlc.prGate = 'pr-green-then-test'`, `draft.sdlc.prGateCustom = null`.
    2. `'switch-to-pr-gate'`: sets `draft.sdlc.prGate = 'pr-green-then-test'`, `draft.sdlc.prGateCustom = null`.
    3. `'keep-custom'`: leaves `draft.sdlc` unchanged.

### 3. Playbook, Dogfooding, and Vendored Sync

1. Update `skills/reporig/SKILL.md` Update Mode Step 2 item 4 to include `2026-12-22-pr-green-then-test-custom-migration` among the questionnaire examples.
2. Sync `.agents/skills/reporig/SKILL.md` (preserving `metadata.internal: true`) and `.agents/skills/reporig/scripts/upgrades.mjs`.
3. Run `node skills/reporig/scripts/cli.mjs ack-upgrades --cwd .` (or record `'2026-12-22-pr-green-then-test-custom-migration'` in `.agents/reporig.json` `evaluatedUpgrades`) so `timothyjordan/reporig` preserves its custom `roborev` PR gate and passes dogfood compliance with `hasRecommendations: false`.
