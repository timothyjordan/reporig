# Reporig Audit Modes, State-of-the-Art Rubric, and Weekly Freshness Design

Date: 2026-12-29
Status: Draft (pending user approval)
Repositories: `timothyjordan/reporig` (primary), `timothyjordan/reporig-internal` (companion weekly research automation)

## 1. Intent and Why

Many teams already maintain `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/*`, or Copilot instructions and do not want to adopt third-party skill packs or replace their workflow rules with a `reporig` SDLC preset. They still want a fast, trustworthy way to verify that their existing setup follows state-of-the-art harness behavior and agentic coding practices (such as Three-Tier Progressive Disclosure, accurate commands, and clean cross-harness loading), apply targeted improvements safely, and optionally have `reporig` come back later to keep their setup current as harnesses evolve.

Today, `/reporig audit` and `/reporig-audit` are strictly read-only, flag any unfenced `AGENTS.md` as a migration defect (`agents-md-unfenced`), check structural progressive disclosure and OSS licensing rather than a versioned harness/coding rubric, and only offer full `/reporig` adoption as a follow-up.

This design turns auditing into a first-class, low-friction front door for `/reporig` with three clear adoption tiers after the audit (slim one-shot refactor, audit-managed ongoing updates without extra skill packs, or full `reporig` setup), backed by a versioned rubric kept current by the weekly `reporig-internal` research run.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. Make `/reporig audit` (and standalone `/reporig-audit`) evaluate repositories against a versioned, state-of-the-art rubric split into **Neutral Core** findings (harness compatibility, Three-Tier Progressive Disclosure, rule craft/accuracy, secrets hygiene, OSS licensing) and clearly separated **Agentic Execution Advisories** (opt-in suggestions).
2. Make auditing a normal first step when running `/reporig` on an existing (brownfield) repository without `.agents/reporig.json`, pausing at a 4-way post-audit choice menu before entering full Setup Mode.
3. Support three distinct post-audit action paths plus read-only exit:
   - **Option 1 (Slim refactor, one-shot):** deterministically apply approved edits with `--dry-run` preview and rollback, leaving zero `reporig` footprint (no `.agents/reporig.json`, no managed fence, no vendored skills).
   - **Option 2 (Audit + managed `reporig` updates):** apply approved edits while keeping `AGENTS.md` unfenced (custom rules stay owned by maintainers), write a lightweight `.agents/reporig.json` (`managementMode: "audit"`), and self-vendor **only** `reporig` and `reporig-audit` (plus `.claude/skills` link and OSS notices when applicable), disclosing this upfront before applying.
   - **Option 3 (Full `reporig` setup):** continue into the existing 3-stage Setup Mode funnel (curated skills, SDLC preset, providers, managed fence) reusing the audit findings already gathered.
   - **Option 4 (Leave read-only):** exit with zero file edits.
4. Keep Option 2 repositories cleanly upgradeable to Option 3 (Full Setup) later via the same `.agents/reporig.json`.
5. Keep audit recommendations state-of-the-art by bundling a versioned rubric reference in `timothyjordan/reporig` and integrating rubric drift and agentic-practice research into `timothyjordan/reporig-internal`'s weekly probe and runbook.

### Non-Goals
1. Auto-rewriting codebases, linters, CI configs, or application source files during an audit.
2. Adding external npm runtime dependencies to `reporig` or `reporig-internal`.
3. Forcing greenfield repositories (no existing agent files or skills) through an empty audit before Setup Mode.
4. Redesigning `reporig.dev` landing page copy or interactive demo recordings in this milestone (can follow after the engine lands).

### Anti-Goals
1. **Sneaking in skills or fences:** Option 1 must never leave `.agents/reporig.json`, a `<!-- reporig:start -->` fence, or vendored skills behind. Option 2 must never insert a `<!-- reporig:start -->` SDLC fence, install third-party skill packs, or self-vendor `reporig` without clearly stating upfront that `reporig` and `reporig-audit` will be vendored.
2. **Preachy or noisy audits:** Methodology suggestions (Agentic Execution Advisories) must never trigger `needs-migration` status or mix with objective structural/harness defects. Unfenced `AGENTS.md` files must never be flagged as defects.
3. **Breaking existing rigged repos:** All existing `.agents/reporig.json` files without `managementMode` or `audit` fields must remain 100% valid and behave identically as `managementMode: "full"`.
4. **Bypassing deterministic safety:** Neither Option 1 nor Option 2 may hand-edit `AGENTS.md` or `.agents/references/*` without `--dry-run` preview, pointer validation, budget checks, and failure rollback.

## 3. Constraints

1. **Zero external runtime dependencies:** Node.js 20+ native ESM and `git` CLI only in both `timothyjordan/reporig` and `timothyjordan/reporig-internal`.
2. **Single-sourced engine and packaging:** `skills/reporig/references/audit-rubric.md` must live inside `skills/reporig/` so `package.json` (`"files": ["skills", ...]`), plugin manifests, `npx skills add`, and self-vendoring in `skills-manager.mjs` all distribute it automatically without duplicating files into `skills/reporig-audit/`.
3. **OSS license compliance:** Self-vendored `reporig` and `reporig-audit` are licensed under `Apache-2.0`. In Option 2 on open-source repositories, `skills.thirdPartyNotices` defaults to `"file"` (`.agents/THIRD_PARTY_NOTICES.md`) just like Full Setup, with `"per-skill"` and `"none"` options, and host license conflicts (such as `GPL-2.0-only`) are surfaced before applying.
4. **Zero secrets in tracked files:** Never store tokens, API keys, or `.env` values in `.agents/reporig.json`, `AGENTS.md`, or rubric/reference files.
5. **Repo governance boundaries:** `timothyjordan/reporig` remains strictly read-only during automated weekly runs from `timothyjordan/reporig-internal`; weekly updates to the rubric are filed as Linear triage issues in project `reporig` and shipped via normal PRs in `timothyjordan/reporig`.

## 4. Approaches Considered

### Approach 1 (Selected): Dedicated `cli.mjs apply-audit` + `managementMode: "audit"` + bundled `references/audit-rubric.md`
- **Slim refactor (Option 1):** New `cli.mjs apply-audit` subcommand reusing the scratch-file pipeline, pointer validation, Tier 1 budget checks, and rollback with zero `reporig` state written.
- **Audit + managed updates (Option 2):** Extend `.agents/reporig.json` with `managementMode: "full" | "audit"` (default `"full"`) and `audit: { rubricVersion, lastAuditedAt, acknowledgedFindings }`. `cli.mjs apply` and `upgrades.mjs` honor `managementMode === "audit"` natively.
- **Rubric and weekly review:** Versioned `skills/reporig/references/audit-rubric.md` parsed by both `audit.mjs` and `reporig-internal/scripts/probe.mjs`, audited weekly via expanded Track 3 in `reporig-internal/RUNBOOK.md`.
- **Why selected:** Preserves deterministic `--dry-run` and rollback safety across all three options, keeps `apply` and `apply-audit` contracts clean and testable, and uses a single `.agents/reporig.json` so Option 2 upgrades cleanly to Full Setup.

### Approach 2 (Rejected): Playbook-only Slim edits + separate `.agents/reporig-audit.json`
- Agent edits files directly during Option 1 and stores Option 2 state in a second JSON file.
- **Trade-offs:** Drops deterministic `--dry-run` and rollback guarantees on Slim refactors, fragments state across two config files, and complicates upgrading from Option 2 to Full Setup.

### Approach 3 (Rejected): Overloaded `cli.mjs apply --mode slim|audit|full`
- Same schema and rubric as Approach 1, but pushes unmanaged Slim edits through `cli.mjs apply --mode slim`.
- **Trade-offs:** Blurs `cli.mjs apply`'s invariant (requiring `--config` and maintaining `.agents/reporig.json`), adding branching complexity around pack diffing and self-vendoring.

## 5. Detailed Design

### 5.1 User Flows and Routing

#### Entry point 1: `/reporig audit` and standalone `/reporig-audit` (identical interactive behavior)
Both `/reporig audit` (routed in `skills/reporig/SKILL.md`) and standalone `/reporig-audit` (`skills/reporig-audit/SKILL.md`) share the exact same workflow. Inspection and scorecard presentation are strictly read-only; no repository file is mutated until the user explicitly picks Option 1, 2, or 3 and confirms the `--dry-run` preview. Standalone `/reporig-audit` resolves the single-sourced `cli.mjs` engine (`<skill-dir>/../reporig/scripts/cli.mjs` -> `<repo>/.agents/skills/reporig/scripts/cli.mjs` -> `npx --yes reporig`) and executes Options 1 and 2 directly through `cli.mjs` (without duplicating scripts), handing off Option 3 to `/reporig` Setup Mode. `tests/skill-compliance.test.mjs` is updated to enforce this gated-mutation contract.

1. Run `node <cli-path> audit --cwd <repo>`.
2. Read `<reporig-skill-dir>/references/audit-rubric.md`, root `AGENTS.md` (if present), any flagged always-on files (`tier1.otherAlwaysOnFiles`), `tier1.pointers.unindexedDocs`, and `.mcp.json` (if present, read-only secret/hygiene check without printing secrets).
3. Present the **Context and Best-Practices Scorecard** with four clear sections:
   - Overall Status (`healthy`, `needs-recommendations`, or `needs-migration`) + rubric version (`rubric.version`, `rubric.lastReviewed`).
   - Tier Telemetry and License Summary (Tier 1 always-on footprint, Tier 2 scoped rules and skills, Tier 3 cold references/docs, OSS licensing).
   - **Neutral Core Findings** (grouped by `high`, `medium`, `low` with exact file/section actions).
   - **Agentic Execution Advisories** (clearly separated opt-in section; labeled as advisory suggestions rather than defects).
4. Present the **4-way Post-Audit Menu**:
   - **Option 1: Slim refactor (one-shot, unmanaged):** Apply approved improvements directly to your files via `cli.mjs apply-audit` after `--dry-run` preview. Leaves no `.agents/reporig.json`, no managed fence, and no added skills.
   - **Option 2: Audit + `reporig` updates (rules-managed, no third-party skills):** Apply approved improvements while keeping your `AGENTS.md` unfenced, save lightweight audit/harness state in `.agents/reporig.json` via `cli.mjs preset --mode audit` -> `validate` -> `apply --dry-run` -> `apply`, and self-vendor **only** `/reporig` and `/reporig-audit` into `.agents/skills/` (plus `.claude/skills` link) so teammates can re-run audits and updates later. Disclose self-vendoring clearly before applying.
   - **Option 3: Full `reporig` setup:** Hand off to `/reporig` Setup Mode (reusing collected audit findings) for managed SDLC workflow rules and curated skill packs.
   - **Option 4: Leave read-only:** Make no edits.
   (When the repo is already configured with `.agents/reporig.json`, adjust the menu wording: Option 2 becomes "Apply updates via existing `reporig` config", and Option 3 is shown as "Upgrade to full `reporig` setup" only if currently in `managementMode: "audit"`.)
5. **Non-interactive / read-only invocation:** If the caller explicitly requests a read-only audit (or invokes `cli.mjs audit` headlessly), present the Scorecard and stop without mutating files.

#### Entry point 2: Plain `/reporig` on an existing (brownfield) repository
1. Step 0 runs `node <skill-dir>/scripts/cli.mjs inspect --cwd <repo>`.
2. If `mode === "setup"` and `brownfield.hasFootprint === true` in an interactive run (and the user did not invoke `/reporig reset`):
   - Run the full audit flow (steps 1 to 3 above) first and pause at the **4-way Post-Audit Menu**.
   - Choosing Option 1 runs Slim refactor via `cli.mjs apply-audit` and finishes.
   - Choosing Option 2 runs Audit-Managed setup via `cli.mjs preset --mode audit` -> `validate` -> `apply --dry-run` -> `apply` and finishes.
   - Choosing Option 3 continues into Setup Mode (Saved Preference Profiles -> Optional Local Scan -> Stage 1-4, reusing the audit findings already collected without running `audit` a second time).
   - Choosing Option 4 exits read-only.
3. If `mode === "setup"` and `brownfield.hasFootprint === false` (greenfield repo): proceed directly to Setup Mode (no audit pause).
4. In non-interactive / autonomous Setup Mode invocations where the caller supplied full setup directives upfront, preserve existing headless Setup Mode behavior directly.

#### Entry point 3: Plain `/reporig` on an already-configured repository (`mode === "update"`)
- **`managementMode === "full"` (existing behavior + rubric awareness):**
  - Runs standard Update Mode (self-update `reporig` first -> `check-upgrades` -> `draft-upgrades` / `apply` / `ack-upgrades` -> `update-skills`).
  - Also surfaces `rubric-update` advisories if `audit.rubricVersion` is behind the bundled rubric, and stamps the latest `audit.rubricVersion` and `audit.lastAuditedAt` when applied or acknowledged.
- **`managementMode === "audit"` (Audit-Managed Update Mode):**
  1. **Step 1:** Run `cli.mjs check-updates --cwd <repo>`. If `timothyjordan/reporig` has an update, self-update `reporig` and `reporig-audit` first, set `<skill-dir>` to `<repo>/.agents/skills/reporig`, and re-read `SKILL.md` and `references/audit-rubric.md`.
  2. **Step 2:** Run `cli.mjs audit --cwd <repo>` and `cli.mjs check-upgrades --cwd <repo>`. Present the current scorecard, any rubric version delta (`previousRubricVersion -> currentRubricVersion`), and any harness/hygiene/license upgrade items (never nagging to add a fence or skill packs).
  3. **Step 3:** Ask whether the user wants to apply recommended edits, make manual adjustments (such as toggling `claudeBridge` or `thirdPartyNotices`), acknowledge/dismiss current advisories, or **upgrade to full `reporig` setup** (which routes into Setup Mode Stages 1-4 carrying forward project metadata and setting `managementMode: "full"`).
  4. If edits are approved: write scratch `<draft-json>` (via `draft-upgrades`) and any approved scratch `--agents-md` / `--write-reference` / `--write-scoped-agents` files, validate, run `cli.mjs apply --dry-run`, confirm, and run `cli.mjs apply --skip-skills` (or full `apply` when notices or skill links change). If all items are vetoed with no edits, run `cli.mjs ack-upgrades` (which updates `evaluatedUpgrades` and stamps `audit.rubricVersion` / `audit.lastAuditedAt`).

### 5.2 Schema Changes (`.agents/reporig.json` and `schema.mjs`)

Add two top-level fields to `schemaVersion: 1` (fully backward compatible with existing configs):

```json
{
  "schemaVersion": 1,
  "reporigVersion": "0.1.4",
  "managementMode": "audit",
  "updatedAt": "2026-12-29T00:00:00.000Z",
  "evaluatedUpgrades": [],
  "audit": {
    "rubricVersion": "2026-12-29",
    "lastAuditedAt": "2026-12-29T00:00:00.000Z",
    "acknowledgedFindings": []
  },
  "project": {
    "name": "example-app",
    "description": "Short project summary.",
    "packageManager": "npm",
    "commands": {
      "install": "npm install",
      "dev": null,
      "build": null,
      "lint": null,
      "typecheck": null,
      "testUnit": "npm test",
      "testE2e": null
    }
  },
  "harnesses": [],
  "customHarnesses": [],
  "claudeBridge": true,
  "sdlc": null,
  "providers": null,
  "skills": {
    "packs": [],
    "spinePrecedence": null,
    "thirdPartyNotices": "file"
  }
}
```

Validation and normalization rules in `skills/reporig/scripts/schema.mjs`:
1. `managementMode`: enum `["full", "audit"]`, defaults to `"full"` when omitted so every existing `.agents/reporig.json` remains valid without migration.
2. `audit`: optional object. When omitted, normalize to `null` (when present, validate `rubricVersion` is nullable string, `lastAuditedAt` is nullable ISO string, `acknowledgedFindings` is array of non-empty kebab-case finding/advisory IDs deduplicated and sorted).
3. When `managementMode === "full"`: existing `sdlc`, `providers`, and `skills` validation rules apply unchanged.
4. When `managementMode === "audit"`:
   - `sdlc` must be `null` (or omitted, normalized to `null`).
   - `providers` must be `null` (or omitted, normalized to `null`).
   - `skills.packs` must be `[]` (empty array; reject non-empty third-party packs in `"audit"` mode with a clear error directing the user to `managementMode: "full"`).
   - `skills.spinePrecedence` must be `null`.
   - `skills.thirdPartyNotices` (`"file" | "per-skill" | "none"`) and `skills.selfLicense` follow the exact same rules as `"full"` mode.
5. `project.description`: in `"audit"` mode, allow nullable/optional string (auto-populated if blank or omitted) so Option 2 does not require extra questionnaire friction when the user already has a clear `AGENTS.md`.
6. **Starter config CLI (`cli.mjs preset`):**
   - Extend `handlePreset` to accept `--mode <full|audit>` (default `"full"`).
   - When `--mode audit` is passed, `--id` is omitted (if `--id` is also passed, return a clear validation error). Emits a schema-valid `managementMode: "audit"` starter config populated from `inspectRepo(cwd)` (detected `project`, `claudeBridge: true`, `skills.thirdPartyNotices: license.isOpenSource ? "file" : "none"`, `audit: { rubricVersion: CURRENT_RUBRIC_VERSION, lastAuditedAt: null, acknowledgedFindings: [] }`).
   - **[Agent call]** When `--mode full` (default) is used via `buildConfigFromPreset` / `cli.mjs preset`, stamp `audit: { rubricVersion: CURRENT_RUBRIC_VERSION, lastAuditedAt: null, acknowledgedFindings: [] }` so newly rigged `"full"` repos start with zero pending rubric upgrades and automatically receive future rubric bumps, while legacy `"full"` configs with `audit: null` remain unaffected.
7. **Saved Profiles (`profiles.mjs`):**
   - Saved preference profiles represent Full Setup SDLC + skill pack preferences. `profiles save` rejects configs where `managementMode === "audit"` with a clear message, and Option 2 never triggers the post-apply "save profile" prompt.

### 5.3 Deterministic Slim Refactor (`cli.mjs apply-audit`)

Add a new subcommand `apply-audit` to `skills/reporig/scripts/cli.mjs` for Option 1 (one-shot, unmanaged edits):

```bash
node <skill-dir>/scripts/cli.mjs apply-audit \
  --cwd <repo> \
  [--agents-md <scratch-file>] \
  [--write-reference <slug.md>=<scratch-file>]... \
  [--write-scoped-agents <rel-dir>=<scratch-file>]... \
  [--claude-bridge] \
  [--replace-claude-md] \
  [--migrate-claude-skills <all|csv>] \
  [--remove-legacy-files <csv>] \
  [--update-gitignore] \
  [--dry-run]
```

Behavioral contract:
1. **No config required, zero `reporig` footprint written:** Never reads or writes `.agents/reporig.json`, never creates `.agents/skills/reporig` or `.agents/skills/reporig-audit`, never inserts `<!-- reporig:start -->` / `<!-- reporig:end -->` markers.
2. **At least one mutation flag required:** If none of `--agents-md`, `--write-reference`, `--write-scoped-agents`, `--claude-bridge`, `--migrate-claude-skills`, `--remove-legacy-files`, or `--update-gitignore` is provided, fail cleanly with a `CliError`.
3. **`--agents-md <scratch-file>` safety:**
   - Rejects files containing `<!-- reporig:start -->` or `<!-- reporig:end -->` (Slim refactor never injects managed fences).
   - Normalizes lowercase `agents.md` to `AGENTS.md` on write (same case-normalization logic as `apply`).
   - Runs `validateAgentsMdPointers` against the staged filesystem state (including staged `--write-reference`, `--write-scoped-agents`, and `--remove-legacy-files`) and surfaces broken pointers and Tier 1 line/byte budget warnings.
4. **`--claude-bridge` and `--replace-claude-md`:**
   - `--claude-bridge` writes `@AGENTS.md\n` to `CLAUDE.md` only if `CLAUDE.md` does not exist or is already an `@AGENTS.md` bridge.
   - If a non-bridge `CLAUDE.md` exists, `--claude-bridge` preserves it and warns unless `--replace-claude-md` is explicitly passed (`--replace-claude-md` implies `--claude-bridge`).
5. **`--migrate-claude-skills <all|csv>`:**
   - Only consolidates existing `.claude/skills/<name>` directories into `.agents/skills/<name>` and links `.claude/skills -> ../.agents/skills` when explicitly requested. Never copies `reporig` or `reporig-audit`.
6. **`--remove-legacy-files <csv>`:** Uses the exact same allowlist as `apply` (`.cursorrules`, `.cursor/rules/<file>`, `.github/copilot-instructions.md`, `skills-lock.json`).
7. **`--update-gitignore`:** Applies `.env*` / `!.env.example` hygiene via `computeGitignoreUpdate` without Linear key entries.
8. **Atomicity and output:** Uses the same snapshot-and-rollback pattern as `apply` so partial failures restore all modified files cleanly. In both `--dry-run` and real execution, emits structured JSON including `ok`, `dryRun`, `changedFiles`, `warnings`, and a summary of applied operations.

### 5.4 Audit-Managed Mode in `cli.mjs apply`, `inspect.mjs`, and `upgrades.mjs`

1. **`inspect.mjs`:**
   - Adds top-level `managementMode: currentConfig ? currentConfig.managementMode : null` to the `inspectRepo` JSON output (`"full"`, `"audit"`, or `null`).
2. **`cli.mjs apply`:**
   - Adds `--agents-md <scratch-file>` flag (allowed when `config.managementMode === "audit"`; rejected with a clear error when `config.managementMode === "full"` where `--non-managed-header` is used).
   - When `config.managementMode === "audit"`:
     - Does **not** call `applyAgentsMd` to inject `<!-- reporig:start -->` ... `<!-- reporig:end -->`.
     - If `--agents-md <scratch-file>` is passed: validates it has no reporig fence markers, validates pointers and budgets, and writes it to `AGENTS.md` (normalizing `agents.md` case if needed).
     - If `--agents-md` is omitted: leaves existing `AGENTS.md` prose untouched (still normalizing `agents.md` -> `AGENTS.md` case if needed). If existing `AGENTS.md` contains a reporig fence, warns clearly without silently stripping it.
     - Skips `renderReferenceFiles` for SDLC-only references (`spine-precedence.md`, `playwright-e2e.md`, `linear-cli-shim.md`, `linear-cli.mjs`) while still writing any explicit `--write-reference` and `--write-scoped-agents` files.
     - Unless `--skip-skills` is set, self-vendors **only** `reporig` and `reporig-audit` (including `skills/reporig/references/audit-rubric.md`), links `.claude/skills -> ../.agents/skills`, stamps `metadata.internal: true` on self-vendored skills, and syncs third-party notices according to `config.skills.thirdPartyNotices` (preserving any pre-existing custom skills untouched).
     - Updates `CLAUDE.md` per `config.claudeBridge` and `.gitignore` per `computeGitignoreUpdate`.
     - Stamps `audit.rubricVersion` (from bundled `audit-rubric.md`) and `audit.lastAuditedAt` (current ISO timestamp) into normalized `.agents/reporig.json`.
   - When `config.managementMode === "full"`:
     - Behavior remains unchanged, preserving `config.audit` when present (and updating `audit.rubricVersion` / `audit.lastAuditedAt` when a rubric upgrade is applied).
3. **`upgrades.mjs` and `cli.mjs ack-upgrades` / `draft-upgrades`:**
   - **[Agent call] `rubric-update:<currentRubricVersion>` trigger gating:**
     - In `managementMode === "audit"`, always fires when `config.audit?.rubricVersion !== currentRubricVersion`.
     - In `managementMode === "full"`, fires **only** when `config.audit?.rubricVersion` is a non-null string behind `currentRubricVersion`. Legacy `"full"` configs with `audit: null` do not fire `rubric-update` unexpectedly, preserving backward compatibility with existing repos and upgrade tests.
     - Computes exact `changedRuleIds` by comparing each rule's `updated: YYYY-MM-DD` metadata in `audit-rubric.md` against `config.audit.rubricVersion` (ISO date comparison `rule.updated > previousRubricVersion`; if `previousRubricVersion` is `null` in `"audit"` mode, includes all rule IDs). Emits `previousRubricVersion`, `currentRubricVersion`, and `changedRuleIds` on the upgrade item.
   - **[Agent call] `audit.acknowledgedFindings` write path:**
     - Add optional `--ack-findings <csv>` to both `cli.mjs ack-upgrades` and `cli.mjs draft-upgrades` (appending validated kebab-case finding/advisory IDs into `audit.acknowledgedFindings`, deduplicated and sorted).
     - Both `draft-upgrades` and `ack-upgrades` stamp `audit.rubricVersion = currentRubricVersion` and `audit.lastAuditedAt = nowIso` whenever `rubric-update:<currentRubricVersion>` is accepted or acknowledged (or when `managementMode === "audit"`).
   - When `config.managementMode === "audit"`:
     - Filters out full-setup-only advisories (SDLC presets, PR gates, provider slots, `availableOptionalPacks`, and `managed-files-drift` on fenced workflow text).
     - Evaluates:
       1. `rubric-update:<currentRubricVersion>` (with `changedRuleIds` from `audit-rubric.md`).
       2. `hygiene:progressive-disclosure` (when `auditRepo` reports `needsProgressiveDisclosureMigration` or high-severity core findings like `broken-context-pointers`, `stale-documented-commands`, `tier1-over-ceiling`).
       3. Harness and hygiene advisories (`claudeBridge` drift, ESLint `.agents/**` ignore hygiene, `missing-secrets-gitignore`, and notice drift via `license:notices-drift`).
       4. **[Agent call] Self-vendored OSS notices and license conflicts:** In `"audit"` mode on OSS repos where `skills.thirdPartyNotices === "none"` and self-vendored `reporig` skills exist, `2026-12-11-third-party-notices` (and `audit.mjs` `missing-third-party-notices`) fires so `.agents/THIRD_PARTY_NOTICES.md` can be enabled (leaving legacy `"full"` `packs: []` behavior unchanged). When the host license conflicts with Apache-2.0 self-vendored `reporig` (for example `GPL-2.0-only`), `upgrades.mjs` emits a non-mutating `externalAction` / warning advisory (recommending Option 1 Slim refactor or a license exception) rather than a `skills.packs` removal transform, matching `audit.mjs`'s `incompatible-pack-license` finding and `apply`'s `licenseWarnings`.

### 5.5 State-of-the-Art Audit Rubric and Enhanced `audit.mjs`

#### Bundled rubric file: `skills/reporig/references/audit-rubric.md`
A single human- and machine-readable Markdown document bundled inside `skills/reporig/references/`:
- **YAML frontmatter:**
  - `rubricVersion`: `YYYY-MM-DD` (bumped whenever rules are added, changed, or retired).
  - `lastReviewed`: `YYYY-MM-DD` (updated when verified current).
  - `harnesses`: `["antigravity", "claude-code", "codex", "cursor", "gemini-cli", "github-copilot"]`.
- **[Agent call] Per-rule structured metadata and changelog:**
  - Each rule heading uses a stable kebab-case ID (`### [rule-id]`) followed immediately by a machine-parseable metadata line:
    `Meta: category=<core|advisory> | scope=<harness|structure|rule-craft|safety|execution> | detection=<deterministic|hybrid|semantic> | updated=<YYYY-MM-DD>`
  - Followed by concrete check criteria, recommended fix, and source/evidence URLs.
  - A short `## Changelog` section at the end records dated `### YYYY-MM-DD` entries summarizing what changed in each rubric release.
- **Initial Neutral Core rules (`core`):**
  1. **Harness compatibility and loading:**
     - `harness-universal-agents-md`: Root `AGENTS.md` as single canonical entry point across Antigravity, Codex, Cursor, Copilot, Gemini CLI, and Claude Code.
     - `harness-claude-bridge`: `CLAUDE.md` as `@AGENTS.md` bridge by default, with explicit guidance on the Claude Code `v2.1.277+` native `AGENTS.md` + nested `<subdir>/AGENTS.md` opt-out (`claudeBridge: false`) and avoiding duplicate standalone `CLAUDE.md` prose.
     - `harness-legacy-cursor-copilot`: Legacy `.cursorrules`, un-scoped always-on `.cursor/rules/*.mdc` (missing globs or `alwaysApply: true`), and duplicated `.github/copilot-instructions.md` consolidated into `AGENTS.md` or glob-scoped Tier 2 files.
     - `harness-unified-skills-dir`: Skills unified under `.agents/skills/` with `.claude/skills -> ../.agents/skills` link rather than split copies.
     - `harness-context-limits`: Respecting harness instruction byte/line caps (Codex `32 KiB` default cap, Claude/Cursor/Antigravity attention dilution above ~100 to 130 root lines).
  2. **Three-Tier Progressive Disclosure and context hygiene:**
     - `structure-tier1-budget`: Root always-on instructions `<= 100` target lines, `<= 130` ceiling, `<= 16,000` bytes.
     - `structure-monolithic-sections`: No inline wiki essays (`> 25` lines), long code blocks (`> 12` lines), or brittle ASCII directory trees in Tier 1; extract to Tier 2 `<subdir>/AGENTS.md` or Tier 3 `.agents/references/*` / `docs/*`.
     - `structure-context-map-pointers`: Every Tier 1 pointer resolves on disk (`broken-context-pointers`), and repo docs/references/nested `AGENTS.md` files are indexed in `## Context map`.
     - `structure-tier2-limits`: Nested `<subdir>/AGENTS.md` `<= 100` lines; `SKILL.md` bodies `<= 500` lines; always-on skill metadata count/tokens within advisory budget.
  3. **Rule craft, accuracy, and safety:**
     - `core-stale-commands`: Documented build, lint, typecheck, and test commands in `AGENTS.md` match actual repo manifests (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Makefile`).
     - `core-contradictions-and-duplication`: No conflicting rules across `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/*`, or nested `AGENTS.md` files.
     - `core-linter-prose-bloat`: Style/formatting minutiae enforced by linters or formatters belong in tooling config, not always-on prose.
     - `core-vague-filler`: Remove non-falsifiable filler ("write clean code", "follow best practices", "be careful") that consumes tokens without steering behavior.
     - `core-secrets-and-safety`: `.gitignore` ignores `.env*` (`!.env.example`), no hardcoded secrets/tokens in instruction files or `.mcp.json`, and basic guardrails against destructive commands or secret leaks.
  4. **OSS licensing and attribution:** Existing `incompatible-pack-license`, `missing-pack-license`, `readme-only-pack-license`, and `missing-third-party-notices` checks.
- **Initial Agentic Execution Advisories (`advisory`, clearly separated from `findings[]`):**
  1. `exec-verification-loop`: Document canonical build/lint/typecheck/test commands and require agents to run and verify them before claiming completion.
  2. `exec-spec-before-code`: Recommend writing a brief spec or plan before multi-file or architectural changes.
  3. `exec-spec-verification-oracle`: Recommend verifying tests against written requirements or acceptance criteria rather than mirroring implementation details.
  4. `exec-autonomy-tiers`: Recommend explicit Always / Ask-First / Never boundaries for high-blast-radius actions (dependencies, schema migrations, CI/deploy changes, shared branches).
  5. `exec-context-and-review-isolation`: Recommend isolating independent review/verification or large exploratory searches in fresh context/subagents when supported by the harness.

#### Updates to `skills/reporig/scripts/audit.mjs`
1. **Parse bundled rubric metadata:** Export `loadAuditRubricMeta()` reading `../references/audit-rubric.md` frontmatter and per-rule `Meta:` lines; return `rubric: { version, lastReviewed, harnesses, rules: [{ id, category, scope, detection, updated }], coreRuleIds, advisoryRuleIds }` in `auditRepo(cwd)`.
2. **Remove `agents-md-unfenced` defect:** Remove `agents-md-unfenced` from `findings` and `migrationTriggerIds`. Keep `tier1.agentsMd.hasReporigFence` as factual telemetry, and retain `malformed-reporig-fence` (`high` severity).
3. **Add deterministic `stale-documented-commands` check (`core`, `medium` severity):**
   - Inspect root `AGENTS.md` (outside HTML comments) for explicit package-manager script invocations (`npm run <script>`, `pnpm [run] <script>`, `yarn <script>`, `bun run <script>`).
   - When `package.json` exists in the repo root, verify named scripts exist in `package.json`'s `scripts` map and flag missing scripts (ignoring placeholders like `<script>` or example code blocks clearly marked as generic templates). Also flag mismatched package manager references when lockfiles clearly establish a single package manager (for example documenting `npm install` in a `pnpm-lock.yaml` repo without mentioning `pnpm`).
4. **Add deterministic `missing-secrets-gitignore` check (`core`, `medium` severity):**
   - When the repo has code/manifests or an existing `.gitignore`, check via `computeGitignoreUpdate` whether `.env*` ignore hygiene is missing and emit `missing-secrets-gitignore`.
5. **[Agent call] Runtime semantics for `audit.acknowledgedFindings`:**
   - `auditRepo(cwd)` reads `config.audit?.acknowledgedFindings` when `.agents/reporig.json` is valid and annotates matching items in `findings[]` and `advisories[]` with `acknowledged: true` (non-matching items get `acknowledged: false`). Items are never silently dropped from JSON output.
   - Only `advisories[]` and `low`-severity findings are excluded from driving `status` (`needs-recommendations`) when `acknowledged: true`. `high` and `medium` core defects always drive `status` and `needsProgressiveDisclosureMigration` regardless of `acknowledgedFindings`.
6. **Add `advisories[]` top-level array in `auditRepo(cwd)` output:**
   - Never changes `status` to `needs-migration` or `needs-recommendations` on its own.
   - Emits deterministic advisory signals where reliable, starting with:
     - `exec-verification-loop`: emitted when `inspect` detects runnable test/lint/typecheck/build commands in repo manifests, root `AGENTS.md` exists, and none of the detected test/check commands appear in `AGENTS.md`.
     - `exec-autonomy-tiers`: emitted when root `AGENTS.md` exists and has no detectable safety/boundary heading or explicit "never" / "do not" / "ask first" / "approval" guardrail cues.
   - The skill playbooks layer semantic review of all `advisory` rubric entries on top of `advisories[]`, presenting them in a clearly separated **Agentic Execution Advisories (Opt-In)** section.
7. **OSS notice check in `"audit"` mode:** In `audit.mjs`, emit `missing-third-party-notices` when `hostLicense.isOpenSource` and (`configuredPacks.length > 0` OR (`parsedConfig.config?.managementMode === 'audit'` and `hasSelfSkills`)) and (`thirdPartyNoticesMode === 'none'` or `noticesDrift.drifted`).

#### Self-vendoring update (`skills/reporig/scripts/skills-manager.mjs`)
Ensure self-vendoring copies `skills/reporig/references/` alongside `SKILL.md`, `LICENSE`, and `scripts/` into `<target-repo>/.agents/skills/reporig/references/` (and verifies `audit-rubric.md` is included in npm tarball packaging tests).

### 5.6 Weekly State-of-the-Art Freshness (`timothyjordan/reporig-internal`)

1. **`scripts/probe.mjs`:**
   - Read `<reporigDir>/skills/reporig/references/audit-rubric.md` during each weekly probe.
   - Parse YAML frontmatter (`rubricVersion`, `lastReviewed`, `harnesses`) and extract declared rule IDs and `updated` dates grouped by `core` vs `advisory`.
   - Compute `daysSinceLastReviewed` relative to current UTC date and detect rubric version changes against `state/ledger.json`'s `rubricSnapshot`.
   - Emit `auditRubric: { ok, path, rubricVersion, lastReviewed, daysSinceLastReviewed, harnesses, coreRuleIds, advisoryRuleIds, changedSinceLastRun }` in `/tmp/reporig-probe.json`.
2. **`RUNBOOK.md` and `prompts/weekly-research.md`:**
   - Expand **Track 3** into **Harness, `AGENTS.md`, and Agentic Coding Best Practices**:
     - Check official changelogs, release notes, and docs for **Antigravity, Claude Code, Codex (OpenAI), Cursor, Gemini CLI, and GitHub Copilot**.
     - Check high-signal, evidence-backed agentic coding and execution guidance (progressive disclosure limits, instruction adherence research, verification patterns, MCP/hook/skill loading changes) from primary harness vendors and reputable engineering sources (filtering out unverified hype).
     - Diff every finding directly against `skills/reporig/references/audit-rubric.md` and `skills/reporig/scripts/audit.mjs` (using `auditRubric` from `/tmp/reporig-probe.json`).
     - File right-sized Linear triage issues (`--project reporig --state Todo --assignee none --label triage`) whenever a rule needs updating, retiring, or adding, explicitly noting the `rubricVersion` bump, per-rule `updated: YYYY-MM-DD` bump, and `## Changelog` entry so Option 2 and Option 3 repositories automatically receive the exact changed rules on their next `/reporig` run.
   - Update Step 5 (`state/ledger.json`) to store `rubricSnapshot` alongside `catalogSnapshot`, and record `auditRubric` status in `reports/YYYY-MM-DD.md`.
3. **Tests in `reporig-internal`:**
   - Add unit tests in `timothyjordan/reporig-internal/tests/` covering `parseAuditRubric()` (valid rubric, missing file, malformed frontmatter, rule ID and `updated` date extraction, and version-diff detection).

## 6. What Is Left to the Builder

1. **Internal helper decomposition in `cli.mjs`:** Extracting shared scratch-file validation, reference/scoped-agent staging, legacy-file cleanup, and rollback helpers between `handleApply` and `handleApplyAudit`.
2. **Exact regex and parser heuristics for `stale-documented-commands`:** Tuning command extraction to minimize false positives on prose mentions or code examples while reliably catching broken `package.json` scripts and lockfile-mismatched package managers.
3. **Exact prose of `skills/reporig/references/audit-rubric.md`:** Writing crisp, plain-English entries for each core and advisory rule with verified primary source links (no em dashes or spaced hyphens).
4. **Test organization across `tests/`:** Adding unit, integration, packaging, skill-compliance, and E2E CLI tests in `timothyjordan/reporig/tests/` plus probe unit tests in `timothyjordan/reporig-internal/tests/`, updating `.agents/references/architecture.md` and `README.md`.
