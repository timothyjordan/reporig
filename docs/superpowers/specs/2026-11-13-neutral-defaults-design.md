# Neutral Defaults, TestBotPro Launch Decoupling, and Opt-In Local Scan Design (`TJ-1963`)

## Intent and Why

`reporig` must act as a neutral, general-purpose workflow engine for any developer or engineering team rather than assuming a single author's personal `AGENTS.md` preferences, harness pair, or unlaunched private repositories. In addition, `reporig` and `testbotpro` must be decoupled so both projects can launch independently without cross-repo private dependencies.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Remove `timothyjordan/testbotpro` from curated defaults (`CURATED_SKILLS`, `cli.mjs preset`, `SKILL.md`, `README.md`, and hardcoded `testbotpro-workflow.md` reference generation) so users who want `testbotpro` add it via custom `<owner>/<repo>` write-in.
  2. Remove em-dash avoidance (`noEmDashes`) as a baked-in preset default (`noEmDashes: false` across all four `SDLC_PRESETS`) and remove all `noEmDashes` / "no em dashes" setup callouts from `SKILL.md` and `README.md` (broader configurable writing guidelines are tracked in Linear backlog issue `TJ-1966`).
  3. Neutralize remaining personal defaults in `schema.mjs` (`harnesses` fallback `['claude-code']` instead of `['claude-code', 'antigravity']`) and in the `SKILL.md` reference JSON (`pr-with-test-plan`, `github-issues`, `noEmDashes: false`, `obra/superpowers` only).
  4. Give users an explicit opt-in choice during interactive Setup Mode in `SKILL.md` to scan local environment files (`~/.claude/`, `~/.gemini/`, `~/.agents/`, `~/.codex/`, `~/.cursor/`, and local repo docs) to recommend harnesses, skill write-ins, providers, and workflow overrides, while keeping preset descriptions strictly neutral.
- **Non-Goals:**
  1. Building the full configurable writing-guidelines system for `AGENTS.md` (deferred to `TJ-1966`).
  2. Automatic `$HOME` filesystem scanning inside `cli.mjs inspect`.
- **Anti-Goals:**
  1. Baking personal punctuation preferences, private GitHub repositories, or author-specific stack defaults into base SDLC presets.
  2. Reading outside `<repo>` without explicit user consent.

## Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM only.
- Existing `.agents/reporig.json` files that already set `writingStyle.noEmDashes: true` or include custom `<owner>/<repo>` packs (`kind: "verification"` or `"custom"`) must remain schema-valid and render cleanly without breaking backward compatibility.
- Managed `AGENTS.md` output must stay deterministic and within `<= 110` managed lines.

## Approaches Considered

1. **Approach A (Selected, with opt-in local scan):** Keep `cli.mjs` 100% repo-scoped and deterministic, strip personal defaults and `testbotpro` coupling from `catalog.mjs`, `schema.mjs`, `cli.mjs`, `render-agents-md.mjs`, `render-references.mjs`, and `SKILL.md`, and add an interactive Setup Mode prompt in `SKILL.md` offering to scan local harness/global files on disk for tailored recommendations.
2. **Approach B (Rejected):** Scan `$HOME` automatically inside `cli.mjs inspect`. Rejected because `cli.mjs` should remain repo-deterministic and sandbox-safe, and users should explicitly opt in before scanning local files outside the repository.

## Decisions Confirmed by User

1. **Decouple `testbotpro`:** Remove `timothyjordan/testbotpro` from curated defaults (`CURATED_SKILLS` retains `pbakaus/impeccable` and `timothyjordan/a14y`, both public); users add `testbotpro` via custom `<owner>/<repo>` write-in (`kind: "verification"` or `"custom"`).
2. **Remove em-dash setup callouts:** Drop em-dash callouts from repo setup and preset defaults; track first-class `AGENTS.md` writing guidelines in Linear backlog issue `TJ-1966`.
3. **Opt-in local file scan:** Follow Approach A, adding an explicit user option during Setup Mode to scan local files (`~/.claude/`, `~/.gemini/`, `~/.agents/`, `~/.codex/`, `~/.cursor/`, and local workspace notes) and recommend skills, harnesses, and workflow settings from what is found.

## Builder Calls (For Review)

1. **Full `testbotpro` decoupling in renderer and dogfood config:** Remove `testbotpro-workflow.md` from `MANAGED_REFERENCE_FILES` (`render-references.mjs` / `render-agents-md.mjs`) so `reporig` carries zero hardcoded `npx testbotpro` CLI flags, render any `kind: "verification"` write-in pack generically under Tooling & references, and remove `timothyjordan/testbotpro` from this repo's own `.agents/reporig.json` so `timothyjordan/reporig` has zero dependency on the private `testbotpro` repo when launched publicly. (This repo's `writingStyle.noEmDashes: true` in `.agents/reporig.json` stays intact via backward-compatible schema support.)
2. **Repo-local harness hint in `cli.mjs preset`:** When `cli.mjs preset` builds a starter draft, infer harnesses from repo-local markers if present (`CLAUDE.md` or `.claude` -> `claude-code`, `.cursor` -> `cursor`, `.github/copilot-instructions.md` -> `github-copilot`, `.codex` -> `codex`), falling back to `['claude-code']`.
