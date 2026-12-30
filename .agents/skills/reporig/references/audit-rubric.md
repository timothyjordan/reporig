---
rubricVersion: "2026-12-29"
lastReviewed: "2026-12-29"
harnesses: ["antigravity", "claude-code", "codex", "cursor", "gemini-cli", "github-copilot"]
---

# Reporig Audit Rubric

This versioned rubric defines how `/reporig audit` and `/reporig-audit` evaluate repository instructions, skill layouts, safety hygiene, and optional agentic execution practices.

Findings are split into two sections:
- **Neutral Core (`category=core`):** Objective harness compatibility, Three-Tier Progressive Disclosure, command and rule accuracy, secrets hygiene, and OSS license compliance. Core findings drive audit status (`healthy`, `needs-recommendations`, or `needs-migration`).
- **Agentic Execution Advisories (`category=advisory`):** Opt-in workflow suggestions that improve autonomous reliability. Advisories never trigger `needs-migration` or `needs-recommendations` on their own.

## Neutral Core: Harness Compatibility and Loading

### [harness-universal-agents-md]
Meta: category=core | scope=harness | detection=deterministic | updated=2026-12-29

- **Check:** Verify a root `AGENTS.md` file exists with canonical uppercase naming so Antigravity, Codex, Cursor, GitHub Copilot, Gemini CLI, and Claude Code load one shared entry point.
- **Recommended fix:** Create or rename root `agents.md` to `AGENTS.md` and consolidate universal project context and rules into it.
- **Sources:** https://agents.md/ , https://developers.openai.com/codex/guides/agents-md , https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions

### [harness-claude-bridge]
Meta: category=core | scope=harness | detection=deterministic | updated=2026-12-29

- **Check:** Verify root `CLAUDE.md` is either a minimal `@AGENTS.md` bridge (default for cross-version Claude Code compatibility) or intentionally omitted (`claudeBridge: false`) when the team standardizes on Claude Code `v2.1.277+` native `AGENTS.md` and nested `<subdir>/AGENTS.md` loading. Flag standalone `CLAUDE.md` prose that duplicates or diverges from `AGENTS.md`.
- **Recommended fix:** Merge unique `CLAUDE.md` guidance into `AGENTS.md` (or `.agents/references/`), then replace `CLAUDE.md` with `@AGENTS.md` or remove it when using native Claude Code `v2.1.277+` loading.
- **Sources:** https://docs.anthropic.com/en/docs/claude-code/memory

### [harness-legacy-cursor-copilot]
Meta: category=core | scope=harness | detection=deterministic | updated=2026-12-29

- **Check:** Flag legacy `.cursorrules`, always-on `.cursor/rules/*.mdc` files (missing `globs` or setting `alwaysApply: true`), and duplicated `.github/copilot-instructions.md` files that fragment always-on Tier 1 context.
- **Recommended fix:** Move universal guidance into `AGENTS.md`, convert path-specific Cursor rules to glob-scoped `.cursor/rules/*.mdc` (`alwaysApply: false`) or nested `<subdir>/AGENTS.md`, and remove superseded legacy files.
- **Sources:** https://docs.cursor.com/context/rules , https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions

### [harness-unified-skills-dir]
Meta: category=core | scope=harness | detection=deterministic | updated=2026-12-29

- **Check:** Verify repository skills live in `.agents/skills/` with `.claude/skills` symlinked to `../.agents/skills` (or mirrored cleanly) rather than split across divergent `.claude/skills/` and `.agents/skills/` directories.
- **Recommended fix:** Consolidate custom skills into `.agents/skills/<name>/SKILL.md` and link `.claude/skills -> ../.agents/skills` so every Agent Skills compatible harness loads identical Tier 2 skills.
- **Sources:** https://agentskills.io/specification

### [harness-context-limits]
Meta: category=core | scope=harness | detection=deterministic | updated=2026-12-29

- **Check:** Verify combined always-on root instruction files stay well inside harness truncation and attention limits (Codex defaults to a 32 KiB combined `AGENTS.md` cap; long always-on files dilute instruction adherence across Claude Code, Cursor, Gemini CLI, Copilot, and Antigravity).
- **Recommended fix:** Keep root always-on instructions concise (`<= 100` target lines, `<= 130` ceiling, `<= 16,000` bytes) and push deep material into Tier 2 scoped rules or Tier 3 reference docs.
- **Sources:** https://developers.openai.com/codex/guides/agents-md , https://geminicli.com/docs/cli/gemini-md/

## Neutral Core: Three-Tier Progressive Disclosure and Context Hygiene

### [structure-tier1-budget]
Meta: category=core | scope=structure | detection=deterministic | updated=2026-12-29

- **Check:** Measure combined always-on Tier 1 lines and bytes across `AGENTS.md` and any other always-on instruction files (`<= 100` lines target, `<= 130` lines ceiling, `<= 16,000` bytes ceiling).
- **Recommended fix:** Trim redundant prose and move long runbooks or domain specifications into `.agents/references/<topic>.md`, keeping a one-line pointer in `## Context map`.
- **Sources:** https://agents.md/

### [structure-monolithic-sections]
Meta: category=core | scope=structure | detection=deterministic | updated=2026-12-29

- **Check:** Flag non-managed root `AGENTS.md` sections longer than 25 lines, code blocks longer than 12 lines, or inline ASCII directory trees (`├──`, `└──`) that quickly go stale and bloat every session.
- **Recommended fix:** Extract deep domain essays and runbooks into Tier 3 `.agents/references/<slug>.md` or `docs/` files, or into Tier 2 `<subdir>/AGENTS.md` for package-local rules, and replace them with concise pointers.
- **Sources:** https://agents.md/

### [structure-context-map-pointers]
Meta: category=core | scope=structure | detection=deterministic | updated=2026-12-29

- **Check:** Verify every file and directory pointer in `AGENTS.md` resolves on disk (except approved lazy artifact folders) and confirm existing `.agents/references/*.md`, `docs/*.md`, and nested `<subdir>/AGENTS.md` files are indexed in `## Context map`.
- **Recommended fix:** Fix or remove broken file paths and add concise one-line `## Context map` entries for unindexed reference docs and scoped `AGENTS.md` files.
- **Sources:** https://agents.md/

### [structure-tier2-limits]
Meta: category=core | scope=structure | detection=deterministic | updated=2026-12-29

- **Check:** Verify nested `<subdir>/AGENTS.md` files stay at or under 100 lines, custom `SKILL.md` bodies stay at or under 500 lines, and always-on skill metadata stays within the advisory budget (`<= 40` skills and `<= 3,000` estimated metadata tokens).
- **Recommended fix:** Move bulky skill templates into `<skill>/references/`, split long nested `AGENTS.md` files into `.agents/references/`, and prune or filter unused skills.
- **Sources:** https://agentskills.io/specification

## Neutral Core: Rule Craft, Accuracy, and Safety

### [core-stale-commands]
Meta: category=core | scope=rule-craft | detection=hybrid | updated=2026-12-29

- **Check:** Verify build, install, lint, typecheck, and test commands documented in `AGENTS.md` exist in repository manifests (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Makefile`) and match the repository lockfile's package manager.
- **Recommended fix:** Update or remove obsolete script names and align package manager commands (`npm`, `pnpm`, `yarn`, `bun`, `uv`, `cargo`, `go`) with the actual repository toolchain.
- **Sources:** https://agents.md/

### [core-contradictions-and-duplication]
Meta: category=core | scope=rule-craft | detection=semantic | updated=2026-12-29

- **Check:** Inspect `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/*`, and nested `<subdir>/AGENTS.md` files for conflicting instructions (for example competing package managers, contradictory test runners, or opposite branching policies) and verbatim duplicated paragraphs.
- **Recommended fix:** Resolve each contradiction to a single canonical rule in Tier 1 (or a clearly scoped Tier 2 override) and delete duplicated copies.
- **Sources:** https://docs.anthropic.com/en/docs/claude-code/memory

### [core-linter-prose-bloat]
Meta: category=core | scope=rule-craft | detection=semantic | updated=2026-12-29

- **Check:** Identify formatting or syntax minutiae in always-on prose (indentation widths, semicolon rules, import sorting, quote style) that are already enforced or better enforced by ESLint, Prettier, Biome, Ruff, rustfmt, or gofmt.
- **Recommended fix:** Remove linter-enforced style prose from `AGENTS.md` and point agents to the canonical lint and format commands instead.
- **Sources:** https://docs.anthropic.com/en/docs/claude-code/memory

### [core-vague-filler]
Meta: category=core | scope=rule-craft | detection=semantic | updated=2026-12-29

- **Check:** Identify non-falsifiable filler rules ("write clean code", "follow best practices", "be careful", "keep code maintainable") that consume Tier 1 tokens without giving an agent a concrete action or check.
- **Recommended fix:** Delete generic filler or replace it with concrete, verifiable commands, paths, or hard constraints.
- **Sources:** https://agents.md/

### [core-secrets-and-safety]
Meta: category=core | scope=safety | detection=hybrid | updated=2026-12-29

- **Check:** Verify `.gitignore` ignores `.env*` (with `!.env.example` exception) in code repositories, confirm no hardcoded API keys, tokens, or private credentials appear in instruction files or `.mcp.json`, and verify basic guardrails against secret leaks and destructive commands.
- **Recommended fix:** Add `.env*` and `!.env.example` to `.gitignore`, replace any literal secrets in `.mcp.json` or docs with environment variable references, and rotate exposed credentials immediately.
- **Sources:** https://docs.github.com/en/code-security/secret-scanning/about-secret-scanning

## Neutral Core: OSS Licensing and Attribution

### [core-oss-licensing]
Meta: category=core | scope=safety | detection=deterministic | updated=2026-12-29

- **Check:** Evaluate vendored third-party skill packs and self-vendored `reporig` skills against the host repository license (`incompatible-pack-license`, `missing-pack-license`, `readme-only-pack-license`) and confirm open-source repositories maintain up-to-date attribution notices (`missing-third-party-notices`).
- **Recommended fix:** Configure `skills.thirdPartyNotices` (`"file"` or `"per-skill"`), resolve or remove incompatible packs, or choose Option 1 (Slim refactor) when host copyleft terms conflict with Apache-2.0 self-vendored skills.
- **Sources:** https://spdx.org/licenses/

## Agentic Execution Advisories (Opt-In)

### [exec-verification-loop]
Meta: category=advisory | scope=execution | detection=hybrid | updated=2026-12-29

- **Check:** Check whether `AGENTS.md` documents the repository's canonical build, lint, typecheck, and test commands and explicitly instructs agents to run and verify them before claiming a task is complete.
- **Recommended fix:** Add a concise commands table and a one-line verification rule requiring green check output before finishing or committing.
- **Sources:** https://docs.anthropic.com/en/docs/claude-code/best-practices

### [exec-spec-before-code]
Meta: category=advisory | scope=execution | detection=semantic | updated=2026-12-29

- **Check:** Check whether repository instructions encourage writing a short spec or implementation plan before non-trivial, multi-file, or architectural edits.
- **Recommended fix:** Add a brief planning rule pointing to the team's spec or design doc location so agents align on scope before editing code.
- **Sources:** https://docs.anthropic.com/en/docs/claude-code/best-practices

### [exec-spec-verification-oracle]
Meta: category=advisory | scope=execution | detection=semantic | updated=2026-12-29

- **Check:** Check whether testing guidance encourages verifying behavior against written specs or acceptance criteria as a black-box oracle rather than mirroring implementation internals or weakening failing tests.
- **Recommended fix:** Add a brief testing rule stating that tests validate documented behavior and that failing spec tests must be triaged rather than deleted or weakened.
- **Sources:** https://docs.anthropic.com/en/docs/claude-code/best-practices

### [exec-autonomy-tiers]
Meta: category=advisory | scope=execution | detection=hybrid | updated=2026-12-29

- **Check:** Check whether root `AGENTS.md` defines clear boundaries separating autonomous actions from human-approval actions (new dependencies, schema or public API changes, CI/CD or deploy edits) and hard stops (committing secrets, force-pushing shared branches).
- **Recommended fix:** Add a compact Always / Ask-first / Never boundary list tailored to the repository's risk profile.
- **Sources:** https://docs.anthropic.com/en/docs/claude-code/best-practices

### [exec-context-and-review-isolation]
Meta: category=advisory | scope=execution | detection=semantic | updated=2026-12-29

- **Check:** Check whether workflows that rely on long explorations, audits, or code reviews recommend isolating independent verification or large searches in fresh context or subagents when supported by the harness.
- **Recommended fix:** Add a brief note recommending fresh-context review or subagent isolation for broad searches and independent verification passes.
- **Sources:** https://docs.anthropic.com/en/docs/claude-code/sub-agents

## Changelog

### 2026-12-29
- Initial versioned state-of-the-art rubric separating Neutral Core findings (harness compatibility, Three-Tier Progressive Disclosure, rule craft and accuracy, secrets hygiene, and OSS licensing) from opt-in Agentic Execution Advisories.
