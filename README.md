# reporig

Rig any software repository with a portable, zero-trust workflow, curated vendored skills, and deterministic `AGENTS.md` rules across AI coding harnesses.

- Website: https://reporig.dev
- Repository: https://github.com/timothyjordan/reporig
- Runtime: Node.js 20+ and `git` CLI (zero external runtime dependencies)

## Why reporig

Coding agents move fast, rationalize shortcuts under pressure, and load instructions differently across harnesses. Freehand `AGENTS.md` edits rot quickly, clobber maintainer notes, or lock a team into one vendor's config directory.

`reporig` pairs a single `/reporig` slash command (`skills/reporig/SKILL.md`) with a zero-dependency Node.js engine (`skills/reporig/scripts/cli.mjs`):

1. **Zero trust in models:** Specs and plans precede non-trivial code, tests verify written specifications instead of mirroring implementation bugs, 3-tier autonomy gates (`Always`, `Ask first`, `Never`) guard risky actions, and deterministic scripts own file rendering and upstream commit SHA checks.
2. **Non-clobbering fenced `AGENTS.md`:** Managed workflow rules render strictly inside `<!-- reporig:start -->` and `<!-- reporig:end -->` within a tight line budget (`<= 110` managed lines). Maintainer notes outside the fence stay untouched byte-for-byte.
3. **Zero vendor lock-in:** Canonical state lives in `.agents/reporig.json`, vendored skills live in `.agents/skills/`, and deeper tool runbooks live in `.agents/references/`. Lightweight bridges (such as `CLAUDE.md` containing `@AGENTS.md` for Claude Code, or a bundled zero-dependency Linear GraphQL CLI for remote Antigravity workspaces without local MCP OAuth) are generated only when selected.
4. **Built-in collaborator portability:** Applying `/reporig` vendors a standalone copy of `skills/reporig/` into `<target-repo>/.agents/skills/reporig/`, so every developer or agent cloning the repository has `/reporig` immediately.

## Installation

### Cross-harness CLI (`skills`)

Install `/reporig` into your personal or project skill directory:

```bash
npx skills add timothyjordan/reporig
```

To copy files directly instead of symlinking:

```bash
npx skills add timothyjordan/reporig --copy
```

### Direct Engine CLI (`npm`)

Run the deterministic `reporig` engine directly via `npx`:

```bash
npx reporig inspect --cwd .
```

### Harness-native setup

| Harness | How `reporig` loads |
|---|---|
| **Claude Code** | Install via `.claude-plugin/plugin.json` or `~/.claude/skills/reporig`. Target repos with `claude-code` enabled receive `CLAUDE.md` (`@AGENTS.md`) bridging to `AGENTS.md` and `.agents/skills/`. |
| **Antigravity** | Install via `plugin.json` or `~/.gemini/config/skills/reporig`. Target repos load `AGENTS.md` and `.agents/skills/` natively, plus `.agents/references/linear-cli.mjs` when Linear is paired with Antigravity. |
| **Codex / Cursor / GitHub Copilot** | Reads `AGENTS.md` and `.agents/skills/` directly from the repository or `~/.agents/skills/reporig`. |

## How `/reporig` Works

Run `/reporig` inside any greenfield or existing repository. Step 0 runs `cli.mjs inspect` and routes automatically based on `.agents/reporig.json` (pass `/reporig reset` to confirm and start fresh over an existing config).

### Setup Mode (when `.agents/reporig.json` is absent)

`/reporig` inspects languages, scripts, package manager, git remote host, CI workflows, and existing `AGENTS.md` files, offers an optional scan of your local harness files (`~/.claude/`, `~/.gemini/`, `~/.agents/`, `~/.codex/`, `~/.cursor/`) to tailor recommendations, and then walks through a 3-stage funnel:

1. **Stage 1: Curated Skill Packs and Spines**
  1. **Lifecycle spines** (`0`, `1`, or multiple, plus custom `<owner>/<repo>` write-ins): `obra/superpowers` (recommended default), `mattpocock/skills`, `addyosmani/agent-skills`. Selecting 2 or more spines prompts 4-stage ownership (`discoverySpec`, `taskBreakdown`, `implementation`, `codeReview`) and vendors only winning stage skills plus non-overlapping utilities so competing `SKILL.md` triggers never collide.
  2. **Verification and craft packs** (auto-suggested from repo signals, plus custom `<owner>/<repo>` write-ins): `pbakaus/impeccable` (UI/UX craft floor when frontend signals exist), `timothyjordan/a14y` (agent-readability checks when web surfaces exist), and any custom verification or craft repository.
2. **Stage 2: Agentic SDLC Preset and Mandatory Gates**
  1. Pick one of 4 presets: `adversarial-zero-trust`, `spec-driven`, `test-driven`, or `lightweight`.
  2. Explicitly confirm the **PR and Human Verification Gate** (`pr-with-test-plan`, `local-test-before-pr`, `direct-or-fast`, or `custom`), then accept or override individual cadence, E2E, autonomy, or plain-English writing rules.
3. **Stage 3: Coding Harnesses and SDLC Providers**
  1. Select active harnesses (`claude-code`, `antigravity`, `codex`, `cursor`, `github-copilot`, or custom write-in).
  2. Confirm **Source/PRs** (`github`, `gitlab`, `bitbucket`, `git-only`, `custom`), **Issues** (`linear`, `github-issues`, `jira`, `local-markdown`, `none`, `custom`), **CI** (`github-actions`, `gitlab-ci`, `circleci`, `local-only`, `none`, `custom`), and **Specs/Plans** (`in-repo`, `linear-docs`, `notion`, `confluence`, `none`, `custom`).

Before mutating any files, `/reporig` validates the draft JSON, runs `apply --dry-run` to preview `AGENTS.md` changes, unfenced append notices, line budgets, and ESLint ignore hygiene, and then runs `apply`.

### Update Mode (when `.agents/reporig.json` is present)

1. Checks upstream skill updates and refreshes self-vendored `timothyjordan/reporig` first when outdated so the latest engine rules run.
2. Runs `check-upgrades` to detect version changes, new options, and advisories, presenting recommendation changes as a line-item veto list and new choices in questionnaire format.
3. Asks whether to modify any workflow rules, gates, providers, harnesses, or selected packs. Builds draft configurations via `draft-upgrades` to a scratch file outside `.agents/reporig.json`, previews with `apply --dry-run`, and runs `apply --skip-skills` on workflow-only edits (or full `apply` when packs change) to update `AGENTS.md` and `.agents/references/`. If all recommendations are vetoed with zero manual edits, runs `ack-upgrades` to persist evaluated IDs without modifying files.
4. Updates remaining outdated skill packs via `update-skills`.

## Deterministic Engine CLI Reference

Always invoke `cli.mjs` through `node` (never as a bare script path):

| Subcommand | Example invocation | Purpose |
|---|---|---|
| `inspect` | `node skills/reporig/scripts/cli.mjs inspect --cwd <repo>` | Scan stack, commands, git remote, CI, existing files, and route `"setup"`, `"update"`, or `"invalid-config"`. |
| `preset` | `node skills/reporig/scripts/cli.mjs preset --id adversarial-zero-trust --cwd <repo>` | Emit a valid starter `reporig.json` populated from detected repo signals and smart skill defaults. |
| `validate` | `node skills/reporig/scripts/cli.mjs validate --config <path>` | Validate schema rules, multi-spine stage ownership, and secret-token exclusion (`exit 0` or `1`). |
| `apply` | `node skills/reporig/scripts/cli.mjs apply --cwd <repo> [--config <path>] [--dry-run] [--skip-skills]` | Vendor skill packs + `reporig`, splice fenced `AGENTS.md`, sync `CLAUDE.md`, `.agents/references/*`, `.gitignore`, and `.agents/reporig.json`. |
| `check-upgrades` | `node skills/reporig/scripts/cli.mjs check-upgrades --cwd <repo>` | Evaluate pending upgrade advisories, line-item vetoes, and questionnaire items against current version. |
| `draft-upgrades` | `node skills/reporig/scripts/cli.mjs draft-upgrades --cwd <repo> --out <draft> [--veto <ids>] [--answer <k=v>]` | Apply accepted upgrades and questionnaire answers to a scratch draft JSON outside `.agents/reporig.json`. |
| `ack-upgrades` | `node skills/reporig/scripts/cli.mjs ack-upgrades --cwd <repo>` | Acknowledge evaluated upgrade IDs in `.agents/reporig.json` without modifying `AGENTS.md` or references. |
| `check-updates` | `node skills/reporig/scripts/cli.mjs check-updates --cwd <repo> [--self-url <url\|none>]` | Compare recorded `commitSha` values against upstream `HEAD` commits and report harness notes. |
| `update-skills` | `node skills/reporig/scripts/cli.mjs update-skills --cwd <repo> [--packs <a,b>] [--self-url <url\|none>]` | Re-clone outdated packs, prune upstream-removed skill folders, and update `commitSha` in `.agents/reporig.json`. |

## Repository Layout

### Source repository (`timothyjordan/reporig`)

```text
reporig/
├── plugin.json                        # Antigravity / generic plugin manifest
├── .claude-plugin/plugin.json         # Claude Code plugin manifest
├── package.json                       # Node 20+ ESM test runner (0 runtime dependencies)
├── AGENTS.md                          # Dogfooded reporig AGENTS.md
├── CLAUDE.md                          # @AGENTS.md bridge
├── .agents/
│   ├── reporig.json                   # Dogfooded canonical manifest
│   └── references/                    # Generated Linear fallback runbooks
├── skills/reporig/
│   ├── SKILL.md                       # Unified /reporig operational playbook
│   └── scripts/                       # Deterministic CLI, catalog, schema, renderer, skill manager
└── tests/                             # Unit, integration, E2E, and skill compliance suites
```

### Target repository artifacts (produced by `/reporig`)

```text
<target-repo>/
├── AGENTS.md                          # Maintainer top sections + <!-- reporig:start --> ... <!-- reporig:end -->
├── CLAUDE.md                          # Written when claude-code is enabled (@AGENTS.md)
└── .agents/
    ├── reporig.json                   # Committed workflow & skill pack manifest (never stores secrets)
    ├── references/                    # Created on demand (spine-precedence, playwright, linear)
    └── skills/
        ├── reporig/                   # Self-vendored /reporig skill + scripts
        └── <skill-name>/              # Flattened upstream skill directories
```

## Development and Verification

Run the full built-in Node test suite:

```bash
npm test
```
