# Design: Configurable `CLAUDE.md` Bridge Opt-Out (`TJ-2064`)

## Intent and Why

Claude Code v2.1.277+ natively reads `AGENTS.md` when no `CLAUDE.md`, `.claude/CLAUDE.md`, or `CLAUDE.local.md` exists at or above the working directory, including nested `<subdir>/AGENTS.md` files (v2.1.290+). Keeping a root `CLAUDE.md` (`@AGENTS.md`) still protects older Claude Code versions, first-run ephemeral CI containers, and developers who use a gitignored `CLAUDE.local.md`, but it suppresses Claude Code's native on-demand loading of nested `<subdir>/AGENTS.md` files under the default `claude-md-or-agents-md` setting. Adding a `claudeBridge` opt-out lets teams choose `AGENTS.md`-only roots without fighting `reporig` drift detection.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  - Keep root `CLAUDE.md` (`@AGENTS.md`) enabled by default (`claudeBridge: true`) so existing behavior and backward compatibility are preserved.
  - Add a top-level boolean `claudeBridge` field in `.agents/reporig.json` (and portable user profiles) defaulting to `true` when omitted.
  - When `claudeBridge: false`, skip creating or modifying `CLAUDE.md` during `cli.mjs apply` and skip `CLAUDE.md` drift checks in `upgrades.mjs`.
  - Warn cleanly during `apply` if `claudeBridge: false` while a root `CLAUDE.md` still exists on disk, and reject `--replace-claude-md` when `claudeBridge: false`.
  - Document the native `AGENTS.md` behavior, caveats, and opt-out in `skills/reporig/SKILL.md` and `README.md`.
- **Non-Goals:**
  - Removing `.claude/skills -> ../.agents/skills` (Claude Code still does not natively scan `.agents/skills/`).
  - Prompting every user about `claudeBridge` during standard interactive `/reporig` onboarding (keep onboarding fast; expose `claudeBridge` as a config/profile option).
- **Anti-Goals:**
  - Never silently delete an existing `CLAUDE.md` file when `claudeBridge` is set to `false`.
  - Never bump `schemaVersion` or break existing `reporig.json` files that omit `claudeBridge`.

## Constraints

- Zero external npm dependencies; Node 20+ native ESM.
- All existing tests (`npm test`) must remain green, with new unit and E2E coverage for `claudeBridge: false`.
- Follow plain English writing style with no em dashes or spaced hyphens as sentence punctuation.

## Approaches Considered

1. **Option A (Keep unconditional `CLAUDE.md`, document only):** Simplest, zero schema change, but teams using nested `<subdir>/AGENTS.md` or wanting an `AGENTS.md`-only root cannot opt out without perpetual `CLAUDE.md` drift warnings.
2. **Option B (Picked: Default-on `CLAUDE.md` with `claudeBridge: false` opt-out):** Preserves full compatibility for CI, older Claude Code versions, and `CLAUDE.local.md` users by default while giving modern Claude Code teams a clean, first-class opt-out wired through `schema.mjs`, `profiles.mjs`, `cli.mjs`, `upgrades.mjs`, and docs.
3. **Option C (Stop scaffolding `CLAUDE.md` on greenfield):** Cleanest root on new repos, but exposes teams to silent `AGENTS.md` skip bugs on first-run ephemeral CI containers and whenever someone creates a local `CLAUDE.local.md`.

## Design Details

- **Schema (`skills/reporig/scripts/schema.mjs`):**
  - Add top-level `claudeBridge` boolean (default `true`) to `buildConfigFromPreset` and `validateConfig`. Reject non-boolean values when provided.
- **Profiles (`skills/reporig/scripts/profiles.mjs`):**
  - Include `claudeBridge` in extracted/validated/applied profile preferences (defaulting omitted values to `true` for older profiles).
- **Apply (`skills/reporig/scripts/cli.mjs`):**
  - Reject `--replace-claude-md` with a `CliError` when `config.claudeBridge === false`.
  - Pass `includeClaudeBridge: config.claudeBridge` to `applyClaudeMd`.
  - When `config.claudeBridge === false`:
    - Do not write or case-normalize `CLAUDE.md` (`shouldWriteClaude = false`).
    - Do not include `'CLAUDE.md'` in `validateAgentsMdPointers` `additionalValidPaths`.
    - If an existing `CLAUDE.md` (case-insensitive) is present on disk, keep it untouched and emit a warning explaining that Claude Code ignores `AGENTS.md` (and nested `<subdir>/AGENTS.md`) while a root `CLAUDE.md` exists unless `Project instructions` is set to `claude-md-and-agents-md`, so the user may delete `CLAUDE.md` once its contents are folded into `AGENTS.md`.
- **Upgrades / Drift (`skills/reporig/scripts/upgrades.mjs`):**
  - Pass `includeClaudeBridge: config.claudeBridge !== false` to `applyClaudeMd`, and gate `foundClaude.needsCaseRename` on `config.claudeBridge !== false`.
- **Audit (`skills/reporig/scripts/audit.mjs`):**
  - Update the non-bridge `CLAUDE.md` remediation hint to mention bridging via `@AGENTS.md` or removing `CLAUDE.md` with `claudeBridge: false` on Claude Code v2.1.277+.
- **Docs (`skills/reporig/SKILL.md`, `README.md`):**
  - Document `claudeBridge: false` opt-out and the Claude Code native `AGENTS.md` tradeoffs while clarifying that `.claude/skills` remains managed.
