---
name: reporig-audit
description: Use when evaluating or auditing a repository's AGENTS.md, CLAUDE.md, references, and skills against harness best practices, three-tier progressive disclosure, rule craft, safety hygiene, and optional agentic execution advisories.
metadata:
  internal: true
---

# Reporig Context Audit (`/reporig-audit`)

Evaluate a repository's agent instruction files, references, safety hygiene, licensing, and installed skills against the versioned `reporig` rubric (`references/audit-rubric.md`). Inspection and Scorecard presentation are strictly read-only; repository edits happen only when the user explicitly selects an action from the 4-way Post-Audit Menu and confirms a `--dry-run` preview.

## Why Three-Tier Progressive Disclosure

1. **Tier 1 (Hot / Always-On Root Index):** Root `AGENTS.md` (bridged by `CLAUDE.md` via `@AGENTS.md`, or omitted via `claudeBridge: false` on Claude Code `v2.1.277+`) plus lightweight `SKILL.md` YAML frontmatter metadata. Keep root `AGENTS.md` at or under `100` lines (`130` line ceiling, `16,000` bytes) as a routing index: project identity, canonical commands, safety boundaries, and a `## Context map` of pointers.
2. **Tier 2 (Scoped / Activated Context):** Subdirectory `<subdir>/AGENTS.md` overrides (`<= 100` lines), glob-scoped rules, and activated `.agents/skills/<name>/SKILL.md` bodies (`<= 500` lines) loaded only when a task enters that domain.
3. **Tier 3 (Cold / On-Demand References and Scripts):** Architecture guides, runbooks, schemas, and scripts under `.agents/references/*`, `docs/*`, and skill `references/` or `scripts/`, fetched only when needed.

## Core Rules

1. **Strictly read-only during inspection, gated mutation after confirmation:** Never create, edit, rename, or delete repository files while inspecting or presenting the Scorecard. Only run mutating commands (`apply-audit` or `apply`) after the user explicitly chooses Option 1 or Option 2 from the 4-way Post-Audit Menu and confirms the `--dry-run` preview. If the caller explicitly requests a read-only audit (or runs headlessly), present the Scorecard and stop without mutating files.
2. **Resolve the single-sourced `reporig` CLI and rubric first:** Set `<skill-dir>` to the directory containing this `SKILL.md` file, then resolve `<cli>` and `<rubric>` in this exact priority order:
   1. If `<skill-dir>/../reporig/scripts/cli.mjs` exists, set `<cli>` to `node <skill-dir>/../reporig/scripts/cli.mjs` and `<rubric>` to `<skill-dir>/../reporig/references/audit-rubric.md`.
   2. Else if `<repo>/.agents/skills/reporig/scripts/cli.mjs` exists, set `<cli>` to `node <repo>/.agents/skills/reporig/scripts/cli.mjs` and `<rubric>` to `<repo>/.agents/skills/reporig/references/audit-rubric.md`.
   3. Else set `<cli>` to `npx --yes reporig` (and use the `rubric` metadata returned by `audit`).
   Never duplicate `scripts/` or `references/` into `skills/reporig-audit/`, and never hand-edit `<repo>/AGENTS.md` directly instead of using `--dry-run` and `apply-audit` or `apply`.
3. **Neutral Core vs. opt-in Advisories:** Never flag an unfenced `AGENTS.md` as a defect, and never mix Agentic Execution Advisories into Neutral Core defects.

## Audit Workflow

### Step 1: Run Deterministic Telemetry

Run `<cli> audit --cwd <repo>` and parse its JSON output (`status`, `rubric`, `needsProgressiveDisclosureMigration`, `budgets`, `tier1`, `tier2`, `tier3`, `licensing`, `findings`, and `advisories`).

### Step 2: Rubric-Guided Semantic Review

Read `<rubric>` (`references/audit-rubric.md`), root `AGENTS.md` (if present), any flagged always-on files (`tier1.otherAlwaysOnFiles`), `tier1.pointers.unindexedDocs`, and `.mcp.json` (if present, read-only secret check without printing secrets):

1. **Neutral Core checks:**
   1. **Harness compatibility and Three-Tier structure:** Root uppercase `AGENTS.md`, `CLAUDE.md` bridge vs. duplicate prose, legacy `.cursorrules` / always-on `.cursor/rules/*.mdc` / duplicated `.github/copilot-instructions.md`, unified `.agents/skills/` with `.claude/skills` link, Tier 1 line/byte budgets, `monolithic-wiki-sections` (`> 25` lines, code blocks `> 12` lines, ASCII trees), `broken-context-pointers`, `unindexedDocs`, and `skill-metadata-bloat` (narrowing irrelevant sub-skills via `selectedSkills` in `.agents/reporig.json`).
   2. **Rule craft, accuracy, and safety:** Stale or mismatched commands (`stale-documented-commands`), contradictions or duplication across instruction files, linter/formatter minutiae in prose, vague filler ("write clean code", "follow best practices"), missing `.env*` ignore hygiene (`missing-secrets-gitignore`), and hardcoded tokens in docs or `.mcp.json`.
   3. **Open-source licensing and attribution (`licensing`):** Surface `incompatible-pack-license`, `missing-pack-license`, `readme-only-pack-license`, and `missing-third-party-notices`.
2. **Agentic Execution Advisories (Opt-In):** Layer semantic review of all five advisory rules (`exec-verification-loop`, `exec-spec-before-code`, `exec-spec-verification-oracle`, `exec-autonomy-tiers`, `exec-context-and-review-isolation`) on top of deterministic `advisories[]`.

### Step 3: Present the Context and Best-Practices Scorecard

Present four concise sections:

1. **Overall Status and Rubric Version:** `healthy`, `needs-recommendations`, or `needs-migration`, plus `rubric.version` and `rubric.lastReviewed`.
2. **Tier Telemetry and License Summary:**
   1. **Tier 1 (Always-On):** `AGENTS.md` lines/bytes vs. `100` target / `130` ceiling, extra always-on root files, broken pointers, and `tier1.combinedAlwaysOnTokens`.
   2. **Tier 2 (Scoped / Activated):** Nested `<subdir>/AGENTS.md` files, glob-scoped rules, and installed skills (`tier2.skills.installedCount`, `oversizedSkills`).
   3. **Tier 3 (Cold On-Demand):** `.agents/references/*` and `docs/*` files, calling out any `unindexedDocs`.
   4. **Licensing and Third-Party Notices:** `licensing.hostLicense.spdx`, `licensing.thirdPartyNoticesMode`, notice presence/drift, and pack license issues.
3. **Neutral Core Findings:** Grouped by severity (`high`, `medium`, `low`) with exact file/section actions (marking any `acknowledged: true` items clearly).
4. **Agentic Execution Advisories (Opt-In):** Clearly separated section labeled as optional workflow suggestions rather than defects.

### Step 4: Present the 4-Way Post-Audit Menu

If the caller requested a read-only audit or invoked this headlessly, stop after Step 3. Otherwise present all four options (when `.agents/reporig.json` already exists, adjust Option 2 to *"Apply updates via existing `reporig` config"* and show Option 3 as *"Upgrade to full `reporig` setup"* only when currently in `managementMode: "audit"`):

1. **Option 1: Slim refactor (one-shot, unmanaged):** Write approved unfenced `AGENTS.md` prose and any extracted Tier 2/3 files to scratch paths outside `<repo>`, preview with `<cli> apply-audit --cwd <repo> [--agents-md <scratch>] [--write-reference <slug.md>=<scratch>] [--write-scoped-agents <rel-dir>=<scratch>] [--claude-bridge] [--replace-claude-md] [--migrate-claude-skills <all|csv>] [--remove-legacy-files <csv>] [--update-gitignore] --dry-run`, wait for explicit confirmation, and run `apply-audit` without `--dry-run`. Leaves zero `.agents/reporig.json`, zero managed fence, and zero added skills.
2. **Option 2: Audit + `reporig` updates (rules-managed, no third-party skills):** Clearly disclose upfront before applying that this keeps `AGENTS.md` unfenced (no `reporig` fence markers), installs zero third-party skill packs, writes a lightweight `.agents/reporig.json` (`managementMode: "audit"`), and will self-vendor **only** `reporig` and `reporig-audit` into `.agents/skills/` (linked at `.claude/skills`, plus `.agents/THIRD_PARTY_NOTICES.md` by default on open-source repos; surface any Apache-2.0 host-license conflict before applying). Run `<cli> preset --mode audit --cwd <repo>` to a scratch `<draft-json>` outside `<repo>/.agents/reporig.json`, validate with `<cli> validate --config <draft-json>`, preview with `<cli> apply --cwd <repo> --config <draft-json> [--agents-md <scratch>] [--write-reference ...] [--write-scoped-agents ...] [--replace-claude-md] [--migrate-claude-skills ...] [--remove-legacy-files ...] --dry-run`, confirm, and run `apply`.
3. **Option 3: Full `reporig` setup:** Hand off to `/reporig` Setup Mode (reusing the collected audit findings) for managed SDLC workflow rules, providers, and curated skill packs.
4. **Option 4: Leave read-only:** Exit with zero file edits.
