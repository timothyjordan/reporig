---
name: reporig
description: Use when setting up or auditing a repository for AI coding agents, generating or updating AGENTS.md workflow rules, configuring SDLC presets, autonomy gates, or tool providers like Linear and GitHub, or checking and updating vendored repository skills.
metadata:
  internal: true
---

# Reporig (`/reporig`)

Rig or audit a repository with portable, zero-trust agent rules, curated vendored skills, a versioned best-practices rubric, and deterministic `AGENTS.md` updates across coding harnesses.

## Core Rules

1. **Resolve `<skill-dir>` first:** Set `<skill-dir>` to the directory containing this `SKILL.md` file (whether loaded from a global skill folder, a harness plugin, `skills/reporig`, or a repo-vendored `.agents/skills/reporig` copy).
2. **Always invoke the engine via `node`:** Run `node <skill-dir>/scripts/cli.mjs <subcommand> ...` for every inspection, audit, `apply-audit`, preset draft, profile operation, validation, apply, `check-upgrades`, `draft-upgrades`, `ack-upgrades`, and update check. Never invoke bare script paths without `node` and `<skill-dir>/`, because plugin packagers strip executable bits and current working directories vary.
3. **Deterministic rendering and Three-Tier Progressive Disclosure:** Keep root `AGENTS.md` as a concise Tier 1 routing map (`<= 100` target lines, `130` line ceiling, `85` managed line ceiling) with a `## Context map` of pointers to Tier 2 (`<subdir>/AGENTS.md` and `SKILL.md` bodies) and Tier 3 (`.agents/references/*` and `docs/*`). Never hand-edit content inside `<!-- reporig:start -->` and `<!-- reporig:end -->`, never hand-edit `<repo>/AGENTS.md` directly prior to `cli.mjs apply` or `cli.mjs apply-audit`, never invent bespoke `.harness/` manifests or custom hook scripts, and never hand-write stub skills in `.agents/skills/` for upstream packs. Always write configuration drafts to a temporary scratch `<draft-json>` file outside `<repo>/.agents/reporig.json` (never edit `<repo>/.agents/reporig.json` directly prior to `cli.mjs apply`), write any user-approved brownfield non-managed header reconciliation to a temporary scratch `<header-md>` file outside `<repo>/AGENTS.md` (or write full unfenced `AGENTS.md` prose to a scratch `<agents-md>` file outside `<repo>/AGENTS.md` for `apply-audit` and `managementMode: "audit"` `apply`), write any extracted reference or scoped `AGENTS.md` prose to temporary scratch files outside `<repo>/.agents/references/` and `<repo>/<subdir>/AGENTS.md`, and pass `--config <draft-json>` to `validate`, `apply --dry-run`, and `apply` (plus `--non-managed-header <header-md>` to `apply --dry-run` and `apply` in `"full"` mode, or `--agents-md <agents-md>` in `apply-audit` and `"audit"` mode `apply`, alongside repeatable `--write-reference <name.md>=<scratch-file>` and `--write-scoped-agents <rel-dir>=<scratch-file>`) so `cli.mjs` deterministically validates pointers, enforces budgets, supports `--dry-run`, and rolls back on failure.
4. **Preserve human repo notes:** Content outside `<!-- reporig:start -->` and `<!-- reporig:end -->` belongs to maintainers, and Option 1 (Slim refactor) and Option 2 (`managementMode: "audit"`) keep `AGENTS.md` completely unfenced. Never silently delete or overwrite existing custom prose in `AGENTS.md` or `CLAUDE.md`; reconcile non-managed headers via `--non-managed-header <header-md>` (or unfenced `AGENTS.md` via `--agents-md <agents-md>`), extract deep wiki sections via `--write-reference` or `--write-scoped-agents`, and bridge migrated `CLAUDE.md` prose via `--replace-claude-md` only when explicitly confirmed by the user.
5. **Zero secrets in tracked files:** Never write API keys, tokens, or `.env` values into `.agents/reporig.json`, `AGENTS.md`, or `.agents/references/`.
6. **Neutral presets, explicit runtime recommendations:** Present `SDLC_PRESETS`, `CURATED_SPINES`, and `CURATED_SKILLS` strictly from their neutral definitions in `<skill-dir>/scripts/catalog.mjs`. Never bake personal prose rules or unconfigured tools into preset descriptions; propose user-specific overrides only when backed by existing repository files, global rules already loaded in session context, or an opt-in local file scan.

## Step 0: Inspect Repository and Route Mode

Before asking questions or editing files, run:

```bash
node <skill-dir>/scripts/cli.mjs inspect --cwd <repo>
```

Route strictly on the JSON output and user arguments:

- **`/reporig audit` requested by user (or pure read-only evaluation request):** Follow **Audit Workflow and 4-Way Post-Audit Menu** below (identical contract to `/reporig-audit`: strictly read-only inspection and Scorecard presentation first, stopping without edits on explicit read-only requests, or offering Options 1 to 4 interactively).
- **`/reporig reset` requested by user:** If `existingFiles.reporigJson` is `true`, show a brief summary of the existing `.agents/reporig.json` and ask for explicit confirmation before re-running **Setup Mode** over it (skipping the brownfield 4-way pause). If `false`, proceed directly to **Setup Mode**.
- **`mode === "setup"`:** Follow **Setup Mode** below.
- **`mode === "update"`:** Follow **Update Mode** below (branching on `inspect.managementMode`: `"audit"` vs. `"full"`).
- **`mode === "invalid-config"`:** Show `configErrors` to the user and ask whether to repair `.agents/reporig.json` (validate with `node <skill-dir>/scripts/cli.mjs validate --config <repo>/.agents/reporig.json` and re-route to Update Mode) or run a fresh Setup Mode configuration.

### Non-Interactive and Autonomous Invocations

If the user or an automated test harness provides explicit configuration choices upfront and instructs `/reporig` to run non-interactively (without pausing for interview questions), still execute the full `cli.mjs` pipeline (`inspect` -> `preset` -> customize JSON -> `validate` -> `apply --dry-run` -> `apply` in Setup Mode, or `inspect` -> `check-updates` -> `check-upgrades` -> `draft-upgrades` / `ack-upgrades` / `apply` -> `update-skills` in Update Mode). When invoked headlessly to check updates, audit, or inspect, report the Scorecard or pending `check-upgrades` items without mutating repository files unless explicit caller instructions accept specific edits or upgrades. Never bypass `cli.mjs` or hand-craft `AGENTS.md` when running headlessly.

When `inspect.brownfield.hasFootprint` is `true` in a non-interactive Setup Mode run where the caller supplied full setup directives upfront, preserve existing headless Setup Mode behavior directly without pausing at the interactive 4-way menu, and honor explicit brownfield flags or reconciliation directives provided by the caller. When the caller gave no explicit prose-editing directive, preserve existing `AGENTS.md` and `CLAUDE.md` text verbatim (omit `--non-managed-header`, `--replace-claude-md`, `--prune-skills`, and `--remove-legacy-files`) and pass `--adopt-skills <overlapping-recognized-skills>` whenever selected `skills.packs` overlap `brownfield.skills.recognizedPacks` (`matchedSkills`) so headless setup adopts recognized pack skills in place without creating prefixed duplicate directories.

If `cli.mjs apply` fails solely because `github.com` is unreachable in an offline sandbox (and no local git pack URLs were supplied):
1. In interactive runs, report the network error and ask whether to retry with network permission or run `node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> --skip-skills`.
2. In explicitly non-interactive offline test runs, fall back to `node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> --skip-skills` and note that remote pack cloning was skipped offline; never invent hand-written stub `SKILL.md` files to mimic upstream packs.

## Audit Workflow and 4-Way Post-Audit Menu

Inspection and Scorecard presentation are strictly read-only; never create, edit, rename, or delete repository files until the user explicitly chooses Option 1, 2, or 3 below and confirms the `--dry-run` preview.

1. **Run deterministic audit telemetry:**
   ```bash
   node <skill-dir>/scripts/cli.mjs audit --cwd <repo>
   ```
2. **Rubric-guided semantic review:** Read `<skill-dir>/references/audit-rubric.md`, root `AGENTS.md` (if present), any flagged always-on files (`tier1.otherAlwaysOnFiles`), `tier1.pointers.unindexedDocs`, and `.mcp.json` (if present, read-only secret check without printing secrets). Evaluate every deterministic and semantic rule in **Neutral Core** (harness compatibility, Three-Tier Progressive Disclosure, stale documented commands, contradictions or duplication, linter prose bloat, vague filler, secrets hygiene, and OSS licensing) and layer semantic review of all five **Agentic Execution Advisories** (`exec-verification-loop`, `exec-spec-before-code`, `exec-spec-verification-oracle`, `exec-autonomy-tiers`, `exec-context-and-review-isolation`) on top of `advisories[]`. Never flag an unfenced `AGENTS.md` as a defect and never mix advisories into Neutral Core defects.
3. **Present the Context and Best-Practices Scorecard** in four clear sections:
   1. **Overall Status and Rubric Version:** `healthy`, `needs-recommendations`, or `needs-migration`, plus `rubric.version` and `rubric.lastReviewed`.
   2. **Tier Telemetry and License Summary:** Tier 1 always-on footprint and `combinedAlwaysOnTokens`, Tier 2 scoped rules and skills (`installedCount`, `oversizedSkills`, `unfilteredMultiSkillPacks`), Tier 3 `.agents/references/*` and `docs/*` (`unindexedDocs`), and OSS license / third-party notices status.
   3. **Neutral Core Findings:** Grouped by `high`, `medium`, `low` with exact file and section actions (marking any `acknowledged: true` items clearly).
   4. **Agentic Execution Advisories (Opt-In):** Clearly separated section labeled as optional workflow suggestions rather than defects.
4. **Stop on explicit read-only or headless requests:** If the caller explicitly requested a read-only audit (or ran headlessly without action directives), stop after presenting the Scorecard without mutating files.
5. **Present the 4-Way Post-Audit Menu (interactive runs):** When `.agents/reporig.json` already exists, adjust Option 2 wording to *"Apply updates via existing `reporig` config"* and show Option 3 as *"Upgrade to full `reporig` setup"* only when currently in `managementMode: "audit"`:
   1. **Option 1: Slim refactor (one-shot, unmanaged):** Write approved unfenced `AGENTS.md` prose and any extracted Tier 2/3 files to scratch paths outside `<repo>`, preview with `--dry-run`, wait for explicit confirmation, and apply via:
      ```bash
      node <skill-dir>/scripts/cli.mjs apply-audit --cwd <repo> [--agents-md <scratch>] [--write-reference <slug.md>=<scratch>] [--write-scoped-agents <rel-dir>=<scratch>] [--claude-bridge] [--replace-claude-md] [--migrate-claude-skills <all|csv>] [--remove-legacy-files <csv>] [--update-gitignore] --dry-run
      ```
      Then run the same `apply-audit` command without `--dry-run` and remove scratch files. Leaves zero `.agents/reporig.json`, zero managed fence, and zero added skills.
   2. **Option 2: Audit + `reporig` updates (rules-managed, no third-party skills):** Clearly disclose upfront before applying that this keeps `AGENTS.md` unfenced (no `<!-- reporig:start -->` markers), installs zero third-party skill packs, writes a lightweight `.agents/reporig.json` (`managementMode: "audit"`), and will self-vendor **only** `reporig` and `reporig-audit` into `.agents/skills/` (linked at `.claude/skills`, plus `.agents/THIRD_PARTY_NOTICES.md` by default on open-source repos; surface any Apache-2.0 host-license conflict before applying). Generate a starter audit draft to a scratch `<draft-json>` outside `<repo>/.agents/reporig.json`:
      ```bash
      node <skill-dir>/scripts/cli.mjs preset --mode audit --cwd <repo>
      ```
      Validate with `node <skill-dir>/scripts/cli.mjs validate --config <draft-json>`, preview with `node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> [--agents-md <scratch>] [--write-reference ...] [--write-scoped-agents ...] [--replace-claude-md] [--migrate-claude-skills ...] [--remove-legacy-files ...] --dry-run`, wait for confirmation, and run `apply` without `--dry-run`. Do **not** prompt to save a preference profile for `managementMode: "audit"`.
   3. **Option 3: Full `reporig` setup:** Continue into **Setup Mode** (reusing the collected audit findings without re-running `audit`) for managed SDLC workflow rules, providers, and curated skill packs.
   4. **Option 4: Leave read-only:** Exit with zero file edits.

## Setup Mode (`mode === "setup"`)

Share a concise summary of detected signals from `inspect` (`projectName`, `languages`, `packageManager`, `commands`, `gitRemoteHost`, `ciProvider`, `license`, and `brownfield.hasFootprint`).

### Brownfield Front Door and Inventory

1. **Interactive brownfield pause (when `brownfield.hasFootprint` is `true` and not `/reporig reset`):** Run **Audit Workflow and 4-Way Post-Audit Menu** above first and pause at the 4-way menu before Saved Preference Profiles and Stage 1.
   1. Choosing **Option 1** runs Slim refactor via `apply-audit` and finishes.
   2. Choosing **Option 2** runs Audit-Managed setup via `preset --mode audit` -> `validate` -> `apply --dry-run` -> `apply` and finishes.
   3. Choosing **Option 3** continues into Saved Preference Profiles, Optional Local Scan, and Stages 1 to 4 below, reusing the audit findings already collected without running `audit` a second time.
   4. Choosing **Option 4** exits read-only.
2. **Greenfield repositories (`brownfield.hasFootprint` is `false`):** Skip the audit pause and proceed directly to Saved Preference Profiles and Setup Mode.
3. **Brownfield inventory summary (when continuing from Option 3, during `/reporig reset`, or in headless brownfield setup):** Summarize what the repository already has from the detected repo-local instruction files (`AGENTS.md` or `agents.md`, non-bridge `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*`, and `.github/copilot-instructions.md`):
   1. **Existing instruction files, rules, and Three-Tier Progressive Disclosure telemetry:** Which files exist, their headings and topics, commands, architecture boundaries, `protectedPaths`, or workflow rules already documented, plus Tier 1 budget and rubric findings (`monolithic-wiki-sections`, `tier1-over-ceiling`, `broken-context-pointers`, `stale-documented-commands`, `missing-secrets-gitignore`, and `unindexedDocs`).
   2. **Existing skills:** Recognized upstream packs in `brownfield.skills.recognizedPacks` (matched via `skills-lock.json` or catalog skill names) and repository-specific skills in `brownfield.skills.customSkills` across `.agents/skills/` and `.claude/skills/`.

### Saved Preference Profiles (`cli.mjs profiles`)

Next, check whether the user has saved preference profiles (`$XDG_CONFIG_HOME/reporig/profiles.json` or `~/.config/reporig/profiles.json`):

```bash
node <skill-dir>/scripts/cli.mjs profiles list
```

1. **If `profiles` is non-empty in interactive runs:** Give the user the option to apply any of their saved profiles (listing each profile's `name` and 1-line `summary`) or use the setup questionnaire.
   1. **Saved Profile Fast Path:** When the user picks a saved profile, run:
      ```bash
      node <skill-dir>/scripts/cli.mjs profiles draft --name <profile-name> --cwd <repo>
      ```
      Note any repository `adaptations` (such as `sdlc.e2eTool`), ask the user to confirm, update, or clear `providers.issues.projectHint` whenever listed in `confirmationsNeeded`, set a concise 1 to 2 sentence `project.description`, write `<draft-json>` to a temporary scratch file outside `<repo>/.agents/reporig.json`, and jump directly to **Stage 4 Step 3** (`validate` -> optional Brownfield Reconciliation when `brownfield.hasFootprint` is `true` -> `apply --dry-run` -> `apply`).
2. **Questionnaire Path (when `profiles` is empty or the user chooses the questionnaire):** Before Stage 1 in interactive runs, offer an **Optional Local Scan**: ask whether the user wants `/reporig` to scan third-party local agent configuration and rule files (`~/.claude/`, `~/.gemini/`, `~/.agents/`, `~/.codex/`, `~/.cursor/`, and local repository docs) to recommend custom `<owner>/<repo>` skill packs, SDLC providers, or workflow overrides. Aside from `reporig`'s own `profiles.json` managed via `cli.mjs profiles`, only read files outside `<repo>` when the user opts in; if they decline (or in headless runs without explicit permission), stay strictly inside `<repo>` and rely only on repository files and any global instructions already loaded in session context. Then walk through the 3-stage funnel.

### Stage 1: Curated Skill Packs, Line-Item Filtering, and Multi-Spine Precedence

Present the curated spine and craft/verification catalog using smart defaults from `inspect` (`hasFrontendUi`, `hasWebSurface`, `hasPlaywright`, `languages`, `stackSignals`, and `license`):

- **License compatibility warnings and third-party notices:** All curated spines and skills in the built-in catalog use permissive open-source licenses (`MIT` or `Apache-2.0`). Show any `inspect.catalogLicenseAdvisories` warnings right next to affected packs before selection so the user can skip them (including `GPL-2.0-only` conflicts with `Apache-2.0` packs, or README-only declarations such as `vercel-labs/agent-skills`, which declares MIT in `README.md` without a root `LICENSE` file). For custom write-ins or pre-existing packs, incompatible copyleft, ShareAlike, or non-commercial licenses (`CC-BY-SA-*`, `GPL-*`, `AGPL-*`, `CC-BY-NC-*`) are flagged because `reporig` modifies vendored `SKILL.md` frontmatter (`metadata.internal: true`), creating an adaptation under ShareAlike/copyleft terms. Confirm `skills.thirdPartyNotices` (`"file"` recommended default on open-source repositories to maintain `.agents/THIRD_PARTY_NOTICES.md`, `"per-skill"` to copy upstream `LICENSE*`/`NOTICE*` files into each vendored skill directory, or `"none"`).
- **Brownfield skill guidance (when `brownfield.hasFootprint` is `true`):** Highlight any packs in `brownfield.skills.recognizedPacks` already installed in the repo (recommending keeping them in `skills.packs` for SHA-tracked updates if still wanted) and confirm that repo-specific `brownfield.skills.customSkills` will be preserved (and consolidated from `.claude/skills/` if desired).
- **Per-pack line-item selection (`selectedSkills`):** Every spine and multi-skill craft/verification pack supports optional `selectedSkills: ["<skill-slug>", ...]` on its `skills.packs[]` entry. By default (when `selectedSkills` is omitted), all published skills passing the pack's `includePaths` and `excludePaths` install. Let the user uncheck individual skills inside any selected multi-skill pack (for example selecting `mattpocock/skills` with `selectedSkills: ["grill-me"]` alone) and record the checked subset in `selectedSkills`.
- **Bucket A: Lifecycle Spines (`kind: "spine"`, pick 0, 1, or multiple, with optional per-spine `selectedSkills`, plus custom `<owner>/<repo>` write-ins):**
  1. `obra/superpowers` (**Recommended default**): Brainstorming, specs, implementation plans, TDD, systematic debugging, and pre-completion verification.
  2. `mattpocock/skills`: Design grilling (`grill-me`, `grill-with-docs`), `/to-spec`, vertical-slice `/to-tickets`, TDD `/implement`, and `/code-review`.
  3. `addyosmani/agent-skills`: Define, plan, incremental build, verification, security and performance review, and ship gates.
  4. `EveryInc/compound-engineering-plugin`: Brainstorm, plan, work, review, and institutional knowledge compounding in `docs/solutions/`.
  5. `garrytan/gstack` (**Callout: filtered to the portable Markdown-only subset**; excludes Bun and compiled browser-binary skills `browse`, `qa`, `setup`, and `ship`): Founder scope review (`office-hours`, `plan-ceo-review`), `plan-eng-review`, `review`, and `retro`.
  6. Custom GitHub `<owner>/<repo>` or git URL write-in (`kind: "spine"`).
- **Multi-spine conflict resolution (REQUIRED whenever 2 or more `spine` packs are selected):** Compute which lifecycle stages have 2 or more selected spines with active checked skills (honoring `selectedSkills` cherry-picks via `computeSpineStageConflicts`). Prompt the user to choose the stage owner for every conflicting stage (defaulting to `obra/superpowers` where present), auto-assign uncontested stages to the sole spine with checked skills in that stage, and record all 4 keys in `skills.spinePrecedence`:
  1. `discoverySpec`: Discovery and Spec Authoring
  2. `taskBreakdown`: Task and Ticket Breakdown
  3. `implementation`: Implementation and Testing Loop
  4. `codeReview`: Code Review and Pre-Ship Audit
  When 0 or 1 spine is selected, set `skills.spinePrecedence` to `null`.
- **Bucket B: Tier 1 Core Craft and Verification Skills (vendor-neutral, multi-select with smart defaults):**
  1. `cloudflare/security-audit-skill` (`kind: "verification"`, default ON): OWASP Top 10, auth, injection, secrets, and dependency security audits.
  2. `blader/humanizer` (`kind: "craft"`, default ON): Strips formulaic AI phrasing and filler from documentation, comments, and copy.
  3. `pbakaus/impeccable` (`kind: "craft"`, default ON when `hasFrontendUi` is `true`, `Apache-2.0` with `NOTICE.md`): UI/UX layout, typography, accessibility, and design polish.
  4. `emilkowalski/skills` (`kind: "craft"`, default ON when `hasFrontendUi` is `true`): Interaction feel, spring physics, gesture responsiveness, and 60fps UI motion craft.
  5. `anthropics/skills#frontend-design` (`kind: "craft"`, opt-in alternative when `hasFrontendUi` is `true`, per-skill `Apache-2.0`): Aesthetic direction and anti-boilerplate visual hierarchy for web interfaces.
  6. `addyosmani/web-quality-skills` (`kind: "verification"`, default ON when `hasWebSurface` is `true`): Core Web Vitals, WCAG accessibility, browser best practices, and SEO audits.
  7. `timothyjordan/a14y` (`kind: "craft"`, default ON when `hasWebSurface` is `true`): Web agent-readability (`llms.txt`, semantic HTML, markdown mirrors).
  8. `timothyjordan/testbotpro` (`kind: "verification"`, `Apache-2.0` with `NOTICE`, default ON when `languages` includes `"js-ts"`, opt-in for other languages for `e2e-http`, `e2e-browser`, and `e2e-cli`): Keyless spec-only clean-subagent adversarial testing (unit, property, and E2E tests via `npx testbotpro`; requires Node.js 22+).
  9. `currents-dev/playwright-best-practices-skill` (`kind: "verification"`, suggested on web/Playwright repos, default ON when `hasPlaywright` is `true`): Resilient Playwright locators, fixture isolation, and zero-flake E2E patterns.
- **Bucket C: Tier 2 Open-Technology Stack Skills (deployment/cloud skills stripped; surfaced when matching stack signals exist, plus custom `<owner>/<repo>` write-ins):**
  1. `vercel-labs/agent-skills#writing-guidelines` (`kind: "craft"`, default ON; declares `MIT` in `README.md` only without a root `LICENSE` file): Active-voice technical docs, changelogs, and UI microcopy rules.
  2. `vercel-labs/agent-skills#react-web` (`kind: "craft"`, default ON when `stackSignals.hasReact` is `true`; declares `MIT` in `README.md` only without a root `LICENSE` file): React 19 component composition, async waterfall elimination, view transitions, and web interface guidelines (excludes `deploy-to-vercel` and Vercel CLI skills).
  3. **PostgreSQL choice (when `stackSignals.hasPostgres` is `true`, offer the choice between both packs or `none`):**
     1. `supabase/agent-skills#postgres-best-practices` (`kind: "craft"`, **Recommended default** when `stackSignals.hasPostgres` is `true`): Pure PostgreSQL indexing, query tuning, connection pooling, locking, and schema design (excludes Supabase BaaS SDK skill).
     2. `microsoft/postgres-skills#postgresql-best-practices` (`kind: "craft"`, opt-in alternative when `stackSignals.hasPostgres` is `true`): Deep 33-reference PostgreSQL DDL, partitioning, JSONB, RLS, pgvector, and vacuuming guide.
  4. `astral-sh/agent-plugins` (`kind: "craft"`, default ON when `languages` includes `"python"`, dual-licensed `Apache-2.0 OR MIT`): Official Astral Python workflow skills for `uv` package management, `ruff` linting and formatting, and `ty` type checking.
  5. `samber/cc-skills-golang` (`kind: "craft"`, default ON when `languages` includes `"go"`): Idiomatic Go concurrency, context propagation, error handling, benchmarks, and testing.
  6. `morganlinton/BeautifulRust` (`kind: "craft"`, default ON when `languages` includes `"rust"`): Idiomatic Rust ownership, error modeling, unsafe invariants, and review checklists.
  7. `callstackincubator/agent-skills` (`kind: "craft"`, default ON when `stackSignals.hasReactNative` is `true`): React Native New Architecture rendering, list performance, and navigation patterns.
  8. `AvdLee/SwiftUI-Agent-Skill` (`kind: "craft"`, default ON when `stackSignals.hasSwift` is `true`): SwiftUI Observation state flow, view identity, and Swift 6 concurrency safety.
  9. Custom GitHub `<owner>/<repo>` or git URL write-in (`kind: "verification"`, `"craft"`, or `"custom"`), including any cloud-provider or platform-specific packs wanted by the team.

### Stage 2: SDLC Profile Preset and Mandatory PR Gate

1. Ask the user to select one of the 5 presets:
  1. `adversarial-zero-trust`: Written spec + plan before non-trivial code, black-box spec test oracle, full 3-tier autonomy boundaries, `all-work` issue lifecycle.
  2. `adversarial-zero-trust-pr`: Adversarial Zero-Trust with the `pr-green-then-test` PR gate (push branch, open PR with verification instructions, wait for CI and automated PR review checks, fix reported issues until green, then stop and notify the user to test before merge).
  3. `spec-driven`: Written spec + plan before non-trivial code, unit + integration tests for spec acceptance criteria, full 3-tier autonomy boundaries, `features-and-bugs` issue tracking.
  4. `test-driven`: Failing test first, strict Red-Green-Refactor loop, small green commits, full 3-tier autonomy boundaries, `existing-only` ticket updates.
  5. `lightweight`: Direct implementation with brief plans on multi-component changes, project checks + core tests before commit, essential safety boundaries, `none` mandatory tickets.
2. **Always explicitly confirm the PR and Human Verification Gate (`sdlc.prGate`):** When the user selects `adversarial-zero-trust-pr`, `sdlc.prGate` is already set to `pr-green-then-test` (do not re-ask the PR gate question unless the user asks for overrides in Step 3). For all other presets, never assume the preset default silently in interactive runs; present all 5 choices:
  1. `pr-with-test-plan` (Recommended general default): Push feature branch when automated checks pass, open a PR with step-by-step verification instructions, never merge without explicit human approval.
  2. `pr-green-then-test`: Push feature branch and open a PR with step-by-step verification instructions, wait for CI and automated PR review checks, fix any reported issues until all checks are green, then stop and notify the user for testing before merge; never merge without explicit human approval.
  3. `local-test-before-pr`: Push branch, provide step-by-step local test instructions (starting dev server when applicable), wait for explicit human sign-off on that local test run before opening a PR, and wait for explicit approval before merge.
  4. `direct-or-fast`: Commit on branch and ask before pushing or merging without mandatory PR ceremony.
  5. `custom`: User write-in policy stored in `sdlc.prGateCustom`.
3. Offer one-step acceptance of remaining preset defaults or targeted overrides (`prGate`, `commitCadence`, `pushCadence`, `e2eTool` such as `"playwright"`, `autonomy.askFirst`, `autonomy.never`, `autonomy.protectedPaths`, `writingStyle.plainEnglish`). When `brownfield.hasFootprint` is `true`, keep preset descriptions strictly neutral per Core Rule 6 while noting which neutral preset, `prGate`, `protectedPaths`, or `writingStyle.plainEnglish` setting aligns with rules already documented in the repo.

### Stage 3: SDLC Providers

`/reporig` configures every repository universally across coding harnesses (`AGENTS.md`, `CLAUDE.md`, `.agents/skills/*`, and `.claude/skills -> ../.agents/skills`), so do not ask the user which coding agent they use. Root `CLAUDE.md` (`@AGENTS.md`) stays enabled by default (`"claudeBridge": true`) to protect older Claude Code versions (`< v2.1.277`), first-run ephemeral CI containers, and personal `CLAUDE.local.md` users; if a user explicitly wants an `AGENTS.md`-only root on Claude Code `v2.1.277+` (for example, to allow native on-demand loading of nested `<subdir>/AGENTS.md` files), set `"claudeBridge": false` in `.agents/reporig.json` (`.claude/skills` remains linked regardless). Confirm the 4 provider slots (every slot supports `custom` write-ins; when `brownfield.hasFootprint` is `true`, highlight issue trackers or spec paths already evidenced by existing repo instruction files):

1. **Source Control (`providers.source`):** `github`, `gitlab`, `bitbucket`, `git-only`, or `custom` (`customName`, `notes`). Auto-default from `gitRemoteHost`.
2. **Issue Tracker (`providers.issues`):** `linear` (ask optional `projectHint` team/project name), `github-issues`, `jira`, `local-markdown`, `none`, or `custom`.
  1. **Linear CLI fallback (`providers.issues.includeCliFallback`):** Only when `linear` is selected, ask a quick yes/no question: *"Include bundled zero-dependency Linear CLI fallback for remote agents without MCP?"* Store the boolean in `providers.issues.includeCliFallback` (when `true`, `cli.mjs apply` renders `.agents/references/linear-cli-shim.md` and `.agents/references/linear-cli.mjs`; for all other issue trackers set `includeCliFallback: false`).
  2. **Reconcile `sdlc.issueCadence`:** If the user selects an active tracker while `sdlc.issueCadence` is `"none"`, ask which cadence to use (`all-work`, `features-and-bugs`, or `existing-only`). If `providers.issues.id` is `"none"`, set `sdlc.issueCadence` to `"none"`.
3. **CI Pipeline (`providers.ci`):** `github-actions`, `gitlab-ci`, `circleci`, `local-only`, `none`, or `custom`. Auto-default from `ciProvider`.
4. **Specs and Plans Home (`providers.specs`):** `in-repo` (defaults to `docs/superpowers/specs` and `docs/superpowers/plans` when `obra/superpowers` leads discovery, else `docs/specs` and `docs/plans`), `linear-docs`, `notion`, `confluence`, `none`, or `custom`.

### Stage 4: Generate Draft, Reconcile Brownfield Footprint, Dry-Run Preview, and Apply

1. Generate a schema-valid starter config from the chosen preset:
   ```bash
   node <skill-dir>/scripts/cli.mjs preset --id <preset-id> --cwd <repo>
   ```
2. Customize the JSON with the Stage 1 to 3 selections (including a concise 1 to 2 sentence `project.description`, confirmed `project.commands`, `sdlc`, `providers`, `skills.packs`, and `skills.spinePrecedence`) and write `<draft-json>` to a temporary scratch file outside `<repo>/.agents/reporig.json` (for example `/tmp/reporig-draft.json`). Never write or edit `<repo>/.agents/reporig.json` in place prior to `cli.mjs apply`.
3. Validate the config before applying:
   ```bash
   node <skill-dir>/scripts/cli.mjs validate --config <draft-json>
   ```
   Fix any reported `errors` before proceeding.
4. **Brownfield Reconciliation and Customization (when `brownfield.hasFootprint` is `true`, or during `/reporig reset` when existing instruction files or skills are present):** Present what changes are needed based on the user's Stage 1 to 3 answers and ask them to confirm or customize how instructions and skills should be reconciled:
  1. **Instructions (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`):** Show which existing rules duplicate the new managed `<!-- reporig:start -->` ... `<!-- reporig:end -->` section, which stale commands or paths need updating, which repo-specific superset notes belong in the Tier 1 top section of `AGENTS.md` (`## This project`, `## Context map`, `## Repo boundaries`), and which deep wiki/runbook sections (`> 25` lines) belong in Tier 2/3 files, then offer:
    1. **Option 1 (Recommended, Three-Tier Progressive Disclosure):** Deduplicate workflow overlaps and consolidate the concise Tier 1 repo-specific superset (including updated commands and a `## Context map` of pointers) into a temporary scratch `<header-md>` file outside `<repo>/AGENTS.md` (for example `/tmp/reporig-header.md`; never hand-edit `<repo>/AGENTS.md` directly before `cli.mjs apply`), extract inline wiki or runbook sections into scratch files passed via repeatable `--write-reference <slug.md>=<scratch-ref>` (linking existing `docs/*` files in place so public docs sites stay clean, and passing `--write-scoped-agents <rel-dir>=<scratch-scoped>` for directory-specific rules), pass `--non-managed-header <header-md>` (plus `--replace-claude-md` when folding standalone `CLAUDE.md` prose into `AGENTS.md`), and ask for explicit user confirmation before passing `--remove-legacy-files <csv>` for allowlisted legacy files (`.cursorrules`, `.cursor/rules/<file>`, `.github/copilot-instructions.md`, `skills-lock.json`).
    2. **Option 2:** Preserve existing `AGENTS.md` and `CLAUDE.md` prose verbatim and append the managed fence below (omit `--non-managed-header`, `--write-reference`, `--write-scoped-agents`, and `--replace-claude-md`).
    3. **Option 3:** Customize which sections stay in the Tier 1 `<header-md>` header versus which sections move to `.agents/references/` or `<subdir>/AGENTS.md` before applying.
  2. **Skills (`.agents/skills/`, `.claude/skills/`):** Offer:
    1. **Option 1 (Recommended):** Pass `--adopt-skills all` to adopt overlapping pack skills cleanly in place without `pack-*` prefix duplicates, pass `--migrate-claude-skills all` when `.claude/skills/` has separate skills to consolidate into `.agents/skills/`, and ask for explicit confirmation before passing `--prune-skills <csv>` for any previously installed pack skills deselected in Stage 1 (preserving `customSkills`).
    2. **Option 2:** Keep pre-existing skill directories untouched and let overlapping incoming pack skills install under prefixed names (omit `--adopt-skills`).
    3. **Option 3:** Customize adoption (`--adopt-skills <csv>`), migration (`--migrate-claude-skills <csv>`), and pruning (`--prune-skills <csv>`) per skill directory.
5. Preview all file mutations (including any selected `[brownfield-flags]`) with `--dry-run`:
   ```bash
   node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> [brownfield-flags] --dry-run
   ```
   Summarize what will be written (`AGENTS.md`, `CLAUDE.md`, `.agents/references/*`, `.agents/THIRD_PARTY_NOTICES.md` when `skills.thirdPartyNotices` is `"file"`, `.agents/skills/*`, `.claude/skills`, `.gitignore`, `reconciledNonManagedHeader`, `wouldNormalizeCaseFrom`, `wouldAdoptDirs`, `wouldMigrateClaudeDirs`, `wouldPruneDirs`, and `legacyFilesWouldRemove`) and surface any warnings:
  1. If `agentsMd.appendedToUnfencedFile` is `true`, note that existing `AGENTS.md` content will be preserved verbatim at the top with the managed `<!-- reporig:start -->` ... `<!-- reporig:end -->` block appended below, and prompt the user to review their top section for overlapping rules.
  2. If `eslintWarning` is non-null, ask the user for confirmation to add `.agents/**` to ESLint `ignores` so vendored skill scripts do not trigger project lint rules.
  3. If `licenseWarnings` is non-empty, highlight every license compatibility or missing-license warning before applying.
  4. If `warnings` reports line or byte budget limits, offer to move lengthy maintainer prose into `.agents/references/`.
6. Run the real apply once confirmed (passing the exact same `[brownfield-flags]`, which writes normalized `<repo>/.agents/reporig.json` after syncing skills), then remove temporary `<draft-json>` and `<header-md>` scratch files:
   ```bash
   node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> [brownfield-flags]
   ```
7. **Check for saved profile match and offer to save on mismatch (interactive Setup Mode only):** After `cli.mjs apply` succeeds, check whether any saved profile already matches identically:
   ```bash
   node <skill-dir>/scripts/cli.mjs profiles match --config <repo>/.agents/reporig.json --cwd <repo>
   ```
   1. **If `matched` is `false`:** Offer to save this repository's portable preferences as a named profile. If the user accepts and chooses a `<profile-name>`, run:
      ```bash
      node <skill-dir>/scripts/cli.mjs profiles save --name <profile-name> --config <repo>/.agents/reporig.json
      ```
      (If `<profile-name>` already exists, ask for explicit confirmation before passing `--overwrite` or ask for a different name; users can also remove profiles on request via `node <skill-dir>/scripts/cli.mjs profiles delete --name <profile-name>`.)
   2. **If `matched` is `true`:** Do **not** offer to save a profile, because `matchedProfile` is already an identical match.
   3. **In non-interactive or autonomous runs:** Do not pause to prompt for saving a profile unless explicitly instructed by the caller.

## Update Mode (`mode === "update"`)

Branch Steps 2 to 4 on `inspect.managementMode` (`"audit"` for Audit-Managed Update Mode vs. `"full"` for Full Update Mode; legacy configs without `managementMode` default to `"full"`).

1. **Step 1 (Check upstream updates and self-update vendored `reporig` first when outdated):**
   1. Run upstream update inspection:
      ```bash
      node <skill-dir>/scripts/cli.mjs check-updates --cwd <repo>
      ```
      (Pass `--self-url <url|none>` only when directed to check a custom self-repo remote or skip remote self-checks.)
   2. If `updates` contains `source === "timothyjordan/reporig"` with `hasUpdate: true` (and the run is not a read-only update check):
      1. Refresh `.agents/skills/reporig` (and `.agents/skills/reporig-audit`) first before evaluating upgrades or updating other packs, and report the updated SHA (`currentSha` -> `remoteSha`) to the user:
         ```bash
         node <skill-dir>/scripts/cli.mjs update-skills --cwd <repo> --packs timothyjordan/reporig
         ```
         If the self-update fails because the remote is unreachable, report the error and ask whether to retry or continue with the currently installed version.
      2. Immediately set `<skill-dir>` to `<repo>/.agents/skills/reporig` and re-read `<repo>/.agents/skills/reporig/SKILL.md` (and `<repo>/.agents/skills/reporig/references/audit-rubric.md`) so both the Update Mode playbook instructions and `cli.mjs` (`audit`, `check-upgrades`, `draft-upgrades`, `validate`, `apply`, and remaining pack updates) run at the latest version.
      3. Continue the update flow from **Step 2** using the newly loaded `SKILL.md` and updated `<skill-dir>` (do not re-run the Step 1 self-update).
2. **Step 2 (Evaluate rubric deltas, `reporig` improvements, deprecations, license advisories, and new options):**
   1. **When `inspect.managementMode === "audit"` (Audit-Managed Update Mode):**
      1. Run both `node <skill-dir>/scripts/cli.mjs audit --cwd <repo>` and `node <skill-dir>/scripts/cli.mjs check-upgrades --cwd <repo>`.
      2. Present the current Context and Best-Practices Scorecard (Neutral Core findings separated from opt-in Agentic Execution Advisories), any `rubric-update:<version>` delta (`previousRubricVersion` -> `currentRubricVersion` and `changedRuleIds`), and any harness, hygiene (`hygiene:progressive-disclosure`, `missing-secrets-gitignore`), or license advisories (`2026-12-11-third-party-notices`, `drift:third-party-notices`, or non-mutating `license:incompatible:timothyjordan/reporig` warnings). Never nag to add a managed fence or third-party skill packs.
   2. **When `inspect.managementMode === "full"` (Full Update Mode):**
      1. Run upgrade check:
         ```bash
         node <skill-dir>/scripts/cli.mjs check-upgrades --cwd <repo>
         ```
      2. Present a concise summary of `currentConfig` (`sdlc.preset`, `sdlc.prGate`, `providers`, `skills.thirdPartyNotices`, installed `skills.packs` with short SHAs and detected licenses, and `previousReporigVersion` -> `currentReporigVersion`).
      3. If `vetoItems` is non-empty (including `rubric-update:<version>` when `audit.rubricVersion` is behind the bundled rubric, `license:incompatible:*` conflicts, or `drift:third-party-notices`), present them as a numbered `[x]` **line-item veto list** (`title`, `rationale`, `recommendedAction`) so the user can accept all with a single "yes" or turn specific items off by number.
      4. If `questionnaireItems` is non-empty (including `2026-12-22-pr-green-then-test-custom-migration`, `2026-12-11-third-party-notices`, `license:missing:*`, `license:unidentified:*`, or `license:partial:*`), ask each item in **questionnaire format** using its structured `options` (recommended option first).
3. **Step 3 (Additional manual changes, optional curated packs or full upgrade, deterministic draft preview, and apply or ack):**
   1. **When `inspect.managementMode === "audit"`:** Ask whether the user wants to apply recommended edits, adjust settings (such as `claudeBridge` or `skills.thirdPartyNotices`), acknowledge or dismiss advisories or low-severity findings via `--ack-findings <csv>`, or **upgrade to full `reporig` setup** (which routes into Setup Mode Stages 1 to 4 carrying forward `project` metadata and `audit.acknowledgedFindings`, setting `managementMode: "full"`, and splicing the managed fence cleanly around existing `AGENTS.md` content).
   2. **When `inspect.managementMode === "full"`:** Ask: *"Do you want to change any other part of your workflow, SDLC gates, providers, or selected skills?"* Whenever `availableOptionalPacks` from `check-upgrades` is non-empty, include an explicit selectable option to **browse and add available optional curated packs** (showing the count and naming highlighted uninstalled packs such as `timothyjordan/testbotpro`, even when `hasRecommendations` is `false` or a pack has `previouslyDeclined: true`). When the user chooses to browse optional packs, list `availableOptionalPacks` with their descriptions and any `licenseCompatibility.status !== "compatible"` notice or warning (skipping `incompatible` packs unless the user explicitly overrides), and add any chosen packs to `<draft-json>`.
   3. If any upgrade item (`requiresApply: true`), questionnaire selection, or manual edit is being applied:
      1. Build `<draft-json>` outside `<repo>/.agents/reporig.json` via:
         ```bash
         node <skill-dir>/scripts/cli.mjs draft-upgrades --cwd <repo> --out <draft-json>
         ```
         (Passing `[--veto <ids> | --accept <ids|none>]`, `[--answer <id=optionId> ...]`, and optional `[--ack-findings <csv>]` to persist dismissed finding or advisory IDs), and layer any requested manual edits onto `<draft-json>` (never editing `<repo>/.agents/reporig.json` in place prior to `apply`, because `apply` reads prior `<repo>/.agents/reporig.json` to diff `previousPacks` and prune removed `installedDirs`, and `--dry-run` must not mutate repository files). When `hygiene:progressive-disclosure` or `rubric-update` edits are accepted (or when the user manually requests `AGENTS.md` cleanup), run `node <skill-dir>/scripts/cli.mjs audit --cwd <repo>`, read `AGENTS.md` (and any unbridged `CLAUDE.md` or legacy files), synthesize updated Tier 1 prose to a scratch file outside `<repo>/AGENTS.md` (`--agents-md <agents-md>` with zero reporig fence markers in `managementMode === "audit"`, or `--non-managed-header <header-md>` in `managementMode === "full"`) plus any extracted scratch files for `--write-reference <slug.md>=<scratch-ref>` and `--write-scoped-agents <rel-dir>=<scratch-scoped>`, and confirm the proposed reconciliation with the user before applying.
      2. Run validation and dry-run preview (including any `[progressive-disclosure-flags]` such as `--agents-md` in `"audit"` mode or `--non-managed-header` in `"full"` mode, `--write-reference`, `--write-scoped-agents`, `--replace-claude-md`, or confirmed `--remove-legacy-files`):
         ```bash
         node <skill-dir>/scripts/cli.mjs validate --config <draft-json>
         node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> --dry-run
         ```
         Surface any warnings (`appendedToUnfencedFile`, `eslintWarning`, `licenseWarnings`, broken pointers, budgets).
      3. Run `apply` (passing the same `[progressive-disclosure-flags]` when accepted):
         1. Workflow, unfenced `AGENTS.md`, or provider edits only (`skills.packs`, `skills.spinePrecedence`, and `requiresSkillSync` unchanged): pass `--skip-skills` so `AGENTS.md`, `CLAUDE.md`, `.claude/skills`, `.agents/references/*`, `audit.rubricVersion`, and `metadata.internal: true` markers on vendored `.agents/skills/*` files update immediately without re-cloning packs:
            ```bash
            node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> --skip-skills
            ```
         2. Skill pack, spine stage, or third-party notice generation changes (`skills.packs` or `skills.spinePrecedence` changed, or `requiresSkillSync: true` for fresh notice/license extraction): omit `--skip-skills` so added packs install, removed packs (`skills.removedDirs`) prune cleanly, and `.agents/THIRD_PARTY_NOTICES.md` or per-skill notices refresh from upstream `LICENSE*`/`NOTICE*` files:
            ```bash
            node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json>
            ```
         Remove temporary `<draft-json>` and scratch markdown files after `apply` succeeds, and apply any accepted `externalActions` (such as adding `.agents/**` to ESLint `ignores`).
   4. Else if `hasRecommendations` was `true` (or the user only wants to acknowledge advisories) and the user vetoed all `requiresApply` items with zero manual edits:
      1. Apply any accepted `externalActions` if present, then run `ack-upgrades` (passing optional `--ack-findings <csv>` when dismissing specific finding or advisory IDs):
         ```bash
         node <skill-dir>/scripts/cli.mjs ack-upgrades --cwd <repo>
         ```
         This saves vetoed IDs and `audit.acknowledgedFindings`, stamps `audit.rubricVersion` and `audit.lastAuditedAt`, and leaves `AGENTS.md` and `.agents/references/*` untouched.
4. **Step 4 (Remaining upstream skill pack updates):**
   1. In `managementMode === "audit"`, there are no third-party skill packs beyond self-vendored `reporig` and `reporig-audit` already refreshed in Step 1; stop here.
   2. In `managementMode === "full"`, using the `check-updates` report (or re-running `node <skill-dir>/scripts/cli.mjs check-updates --cwd <repo>` if `skills.packs` changed in Step 3), present remaining packs with `hasUpdate: true`, plus `harnessNotes` and `externalLockCheck` when non-null.
   3. Ask which outdated packs to update and run:
      ```bash
      node <skill-dir>/scripts/cli.mjs update-skills --cwd <repo> --packs <comma-separated-sources>
      ```
      (Include `timothyjordan/reporig` in selective `--packs` if it was not already updated in Step 1, or omit `--packs` to refresh all configured packs and self-vendored `timothyjordan/reporig`; pass `--self-url <url|none>` when using a custom self-repo URL or skipping remote self-checks.) All `reporig`-managed vendored skills in `.agents/skills/` automatically receive `metadata.internal: true` in their `SKILL.md` frontmatter so `npx skills add` ignores them when the repository also publishes its own skills, and `.agents/THIRD_PARTY_NOTICES.md` (or per-skill license files) refreshes automatically when enabled. Report updated SHAs and refreshed skill directories.

## `.agents/reporig.json` Reference Example

Start from `node <skill-dir>/scripts/cli.mjs preset --id <preset-id> --cwd <repo>` and adapt fields to match this schema:

<!-- x-release-please-start-version -->
```json
{
  "schemaVersion": 1,
  "reporigVersion": "0.1.5",
  "evaluatedUpgrades": [],
  "project": {
    "name": "orbital-api",
    "description": "TypeScript ephemeris and telemetry service.",
    "packageManager": "pnpm",
    "commands": {
      "install": "pnpm install",
      "dev": "pnpm dev",
      "build": "pnpm build",
      "lint": "pnpm lint",
      "typecheck": "pnpm typecheck",
      "testUnit": "pnpm test:unit",
      "testE2e": "pnpm test:e2e"
    }
  },
  "harnesses": [],
  "customHarnesses": [],
  "sdlc": {
    "preset": "adversarial-zero-trust",
    "intentPlanning": "spec-and-plan",
    "verificationOracle": "adversarial-spec-oracle",
    "e2eTool": "playwright",
    "commitCadence": "per-task",
    "pushCadence": "when-all-tasks-complete",
    "prGate": "pr-with-test-plan",
    "prGateCustom": null,
    "mergeGate": "explicit-user-approval",
    "issueCadence": "all-work",
    "autonomy": {
      "askFirst": ["new-dependencies", "existing-migrations-and-contracts", "ci-and-deploy-configs", "other-repositories"],
      "never": ["secrets-and-env-files", "hand-edit-lockfiles-or-generated", "weaken-spec-tests-without-triage", "commit-or-force-push-main"],
      "protectedPaths": ["src/generated/**"]
    },
    "writingStyle": { "plainEnglish": true, "noEmDashes": false }
  },
  "providers": {
    "source": { "id": "github", "customName": null, "notes": null },
    "issues": { "id": "github-issues", "projectHint": null, "includeCliFallback": false, "customName": null, "notes": null },
    "ci": { "id": "github-actions", "customName": null, "notes": null },
    "specs": { "id": "in-repo", "specsDir": "docs/superpowers/specs", "plansDir": "docs/superpowers/plans", "customName": null, "notes": null }
  },
  "skills": {
    "packs": [
      { "source": "obra/superpowers", "url": "https://github.com/obra/superpowers.git", "kind": "spine", "installedDirs": [], "commitSha": null, "installedAt": null }
    ],
    "spinePrecedence": null,
    "thirdPartyNotices": "none"
  }
}
```
<!-- x-release-please-end -->

When 2 or more `kind: "spine"` packs are in `skills.packs`, `skills.spinePrecedence` is required and must assign every stage to one selected spine `source` (and any pack may optionally set `selectedSkills` to cherry-pick a non-empty subset of skill directory slugs):

```json
"packs": [
  { "source": "obra/superpowers", "url": "https://github.com/obra/superpowers.git", "kind": "spine", "installedDirs": [], "commitSha": null, "installedAt": null },
  { "source": "mattpocock/skills", "url": "https://github.com/mattpocock/skills.git", "kind": "spine", "selectedSkills": ["grill-me"], "installedDirs": [], "commitSha": null, "installedAt": null }
],
"spinePrecedence": {
  "discoverySpec": "mattpocock/skills",
  "taskBreakdown": "obra/superpowers",
  "implementation": "obra/superpowers",
  "codeReview": "obra/superpowers"
}
```

For Audit-Managed repositories (Option 2, unfenced `AGENTS.md`, zero third-party packs), generate a starter `managementMode: "audit"` manifest with `node <skill-dir>/scripts/cli.mjs preset --mode audit --cwd <repo>` (which sets `sdlc: null`, `providers: null`, `skills.packs: []`, and `audit.rubricVersion`).

## Anti-Rationalization Table

| Excuse | Reality |
|---|---|
| "I will just edit `AGENTS.md` directly instead of running `cli.mjs apply`." | Hand-edits break determinism, drift from `.agents/reporig.json`, and risk clobbering human notes. Always write a scratch `<draft-json>` outside `<repo>/.agents/reporig.json` and run `node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json>`. |
| "Option 1 Slim refactor is unmanaged, so I will hand-edit `AGENTS.md` instead of using `apply-audit`." | Hand-edits skip `--dry-run` preview, fence rejection, pointer checks, budget checks, and rollback. Always write approved prose to scratch files outside `<repo>` and run `node <skill-dir>/scripts/cli.mjs apply-audit --cwd <repo> ... --dry-run` before applying. |
| "I will quietly vendor `reporig` in Option 2 or flag an unfenced `AGENTS.md` as broken." | Unfenced `AGENTS.md` files are valid by design, and Agentic Execution Advisories are opt-in suggestions rather than defects. Always disclose upfront in Option 2 that `reporig` and `reporig-audit` will be self-vendored with zero third-party packs, and keep Option 1 strictly zero-footprint. |
| "I will build custom `.harness/` manifests, hook scripts, or `BEGIN MANAGED` markers." | `reporig` standardizes on `.agents/reporig.json`, `.agents/references/*`, `.agents/skills/*` (linked at `.claude/skills`), `CLAUDE.md`, and `<!-- reporig:start -->` ... `<!-- reporig:end -->`. Never invent bespoke scaffolding. |
| "I will skip asking about `prGate` because the preset already has a default." | Teams using the same preset differ sharply on `pr-with-test-plan`, `pr-green-then-test`, and `local-test-before-pr`. Always ask the PR gate question in interactive Setup Mode unless the user explicitly selected `adversarial-zero-trust-pr` (which already encodes `pr-green-then-test`). |
| "I will write a stub `SKILL.md` by hand instead of vendoring the upstream pack." | Hand-written stubs miss real skill logic and break `check-updates` SHA tracking. Always let `cli.mjs apply` clone and vendor packs (plus `.agents/skills/reporig/`). |
| "Linear MCP URL in `.mcp.json` is enough for remote agents." | Remote agent sessions often lack interactive MCP OAuth. When `linear` is chosen in Stage 3, ask the `includeCliFallback` yes/no question so `cli.mjs apply` generates `.agents/references/linear-cli-shim.md` and `linear-cli.mjs` when needed. |
| "I can edit `<repo>/.agents/reporig.json` directly before running `cli.mjs apply`." | Overwriting `.agents/reporig.json` in place erases `previousPacks` before `apply` can prune deselected `installedDirs` and mutates repo state before `--dry-run`. Always write `<draft-json>` to a scratch file outside `<repo>/.agents/reporig.json`. |
| "I can skip `--dry-run` or skip `check-updates` when the user says no workflow edits." | `--dry-run` catches unfenced `AGENTS.md` overlaps, budget warnings, and ESLint ignore issues before mutation; `check-updates` is mandatory on every Update Mode run. |
| "I will rewrite preset descriptions around one user's global rules or scan `$HOME` silently." | Presets stay neutral across developers; ask for explicit opt-in before reading local files outside `<repo>`, and present personal matches as recommendations rather than baked-in defaults. |
| "This brownfield repo already has `AGENTS.md`, `CLAUDE.md`, and `.agents/skills/*`, so I will hand-edit `AGENTS.md` or write `.agents/references/*.md` directly before `apply`." | Manual edits bypass `--dry-run` previews, pointer checks, line budgets, case normalization, and failure rollback. Write reconciled prose to scratch files outside `<repo>` and pass `--non-managed-header`, `--write-reference`, `--write-scoped-agents`, `--replace-claude-md`, `--adopt-skills`, `--migrate-claude-skills`, `--prune-skills`, and `--remove-legacy-files` to `cli.mjs apply`. |
| "I will hand-edit `~/.config/reporig/profiles.json` or offer to save a profile without checking `profiles match`." | Hand-diffing profiles leaks repo-specific fields and nags users when an identical profile already exists. Always use `node <skill-dir>/scripts/cli.mjs profiles list|draft|match|save|delete` and only offer to save when `matched` is `false`. |
| "I will skip running `check-upgrades` on Update Mode." | Skipping `check-upgrades` leaves repositories on obsolete settings, misses new workflow capabilities, and fails to record evaluated advisories. Always run `node <skill-dir>/scripts/cli.mjs check-upgrades --cwd <repo>`. |
| "I will run `check-upgrades` before refreshing outdated self-vendored `reporig`, or skip re-reading `SKILL.md` after updating it." | Running `check-upgrades` or following stale playbook steps misses newly added upstream advisories and workflow changes. Always refresh `timothyjordan/reporig` first when outdated, re-read `<repo>/.agents/skills/reporig/SKILL.md`, and run Steps 2 onward with the updated `<skill-dir>`. |

## Red Flags: Stop and Run `cli.mjs`

- About to write or edit `AGENTS.md` or `CLAUDE.md` directly inside the managed block instead of running `node <skill-dir>/scripts/cli.mjs apply`
- About to hand-edit `<repo>/AGENTS.md` directly or run `rm -rf` on `.agents/skills/*` or `.claude/skills/*` instead of passing scratch `--non-managed-header <header-md>` or `--agents-md <agents-md>`, `--adopt-skills`, `--migrate-claude-skills`, `--prune-skills`, or `--remove-legacy-files` to `node <skill-dir>/scripts/cli.mjs apply` or `node <skill-dir>/scripts/cli.mjs apply-audit`
- About to mutate files during audit inspection before the user picks Option 1, 2, or 3 and confirms `--dry-run`, or sneaking `.agents/reporig.json` or vendored skills into Option 1
- About to overwrite `<repo>/.agents/reporig.json` in place instead of passing a scratch `--config <draft-json>` outside `<repo>/.agents/reporig.json`
- About to create `.harness/`, `.claude/rules/`, custom update scripts, or custom fence comments (only the managed `.claude/skills` link is created under `.claude/`)
- About to write a synthetic `SKILL.md` inside `.agents/skills/` instead of vendoring via `skills.packs`
- About to edit `~/.config/reporig/profiles.json` directly or prompt to save a duplicate profile without running `node <skill-dir>/scripts/cli.mjs profiles match`
- Skipping `inspect`, `validate`, `apply --dry-run`, `apply-audit --dry-run`, the interactive `prGate` question (outside `adversarial-zero-trust-pr`), or Update Mode `check-updates` or `check-upgrades`
