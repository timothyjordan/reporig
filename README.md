# reporig

Rig your repo for agents and contributors: zero-trust workflow rules, curated skills included directly in the repository, and tiered `AGENTS.md` context across AI coding harnesses.

- Website: https://reporig.dev
- Repository: https://github.com/timothyjordan/reporig
- Runtime: Node.js 20+ and `git` CLI (zero external runtime dependencies)

## Why reporig

Coding agents move fast, rationalize shortcuts under pressure, and load instructions differently across harnesses. Personal dotfiles only help one machine, while freehand `AGENTS.md` edits rot quickly, clobber maintainer notes, or lock a team into one tool's config directory.

`reporig` pairs `/reporig` (`skills/reporig/SKILL.md`) and `/reporig-audit` (`skills/reporig-audit/SKILL.md`) with a zero-dependency Node.js engine (`skills/reporig/scripts/cli.mjs`):

1. **Included in the repo, shared by the whole team:** Canonical state lives in `.agents/reporig.json`, published upstream skills live in `.agents/skills/`, and applying `/reporig` includes standalone copies of `skills/reporig/` and `skills/reporig-audit/` inside `<target-repo>/.agents/skills/`. Every `reporig`-managed vendored `SKILL.md` in `.agents/skills/` is stamped with `metadata.internal: true` so `npx skills add` ignores vendored skills when a repository also publishes its own skills. Every teammate and coding agent cloning the repository gets `/reporig`, `/reporig-audit`, and the exact same workflow gates immediately.
2. **Three-Tier Progressive Disclosure:** Root `AGENTS.md` stays a concise Tier 1 routing map (`<= 100` target lines, `130` line ceiling, `<= 85` managed lines inside `<!-- reporig:start -->` and `<!-- reporig:end -->`) with a `## Context map` of pointers to Tier 2 (`<subdir>/AGENTS.md` and `SKILL.md` bodies) and Tier 3 (`.agents/references/*` and `docs/*`) instead of a monolithic inline wiki. Maintainer notes outside the fence stay untouched on every update unless explicitly reconciled.
3. **Zero-trust patterns:** Specs and plans precede non-trivial code, tests verify written specifications instead of mirroring implementation bugs, explicit `Always`, `Ask first`, and `Never` autonomy boundaries guard risky actions, and deterministic scripts own file rendering and upstream commit SHA checks.
4. **One rig, any agent:** `CLAUDE.md` (`@AGENTS.md`, enabled by default; opt out via `"claudeBridge": false`) bridges to `AGENTS.md`, `.claude/skills -> ../.agents/skills` links skills without duplicate copies (or copy fallback), and deeper tool runbooks live in `.agents/references/`. Every rigged repository works out of the box across Claude Code, Antigravity, Codex, Cursor, and GitHub Copilot without asking developers to pick one coding harness, with an optional zero-dependency Linear GraphQL CLI fallback (`.agents/references/linear-cli-shim.md` and `linear-cli.mjs`) for remote agents without MCP.

## Installation and quickstart

### Skill (`skills`)

Install `/reporig` and `/reporig-audit` into your personal or project skill directory, then run `/reporig` in your coding agent, answer a few questions, and commit the changes:

```bash
npx skills add timothyjordan/reporig
```

To copy files directly instead of symlinking:

```bash
npx skills add timothyjordan/reporig --copy
```

### CLI (`npm`)

Inspect any repository read-only as JSON in the current working directory via `npx` (or script `audit`, `preset`, `validate`, and `apply` directly):

```bash
npx reporig inspect
```

### Compatibility

| Harness | How `reporig` loads |
|---|---|
| **Claude Code** | Install via `.claude-plugin/plugin.json` or `~/.claude/skills/reporig`. Every rigged repository receives `CLAUDE.md` (`@AGENTS.md`) by default (opt out via `"claudeBridge": false` in `.agents/reporig.json` on Claude Code `v2.1.277+` if you rely on native `AGENTS.md` and nested `<subdir>/AGENTS.md` loading) and `.claude/skills -> ../.agents/skills` so rules and included repo skills load natively. |
| **Antigravity** | Install via `plugin.json` or `~/.gemini/config/skills/reporig`. Target repos load `AGENTS.md` and `.agents/skills/` natively, plus optional `.agents/references/linear-cli-shim.md` and `.agents/references/linear-cli.mjs` when Linear CLI fallback is enabled. |
| **Codex / Cursor / GitHub Copilot** | Reads `AGENTS.md` and `.agents/skills/` directly from the repository or `~/.agents/skills/reporig`. |

## How `/reporig` works

Run `/reporig` inside any greenfield or existing repository. Step 0 runs `cli.mjs inspect` and routes automatically based on `.agents/reporig.json` (pass `/reporig reset` to confirm and start fresh over an existing config).

### Setup Mode (when `.agents/reporig.json` is absent)

Before asking questions, `/reporig` prepares context automatically:

- **Repository inspection:** Scans languages, scripts, package manager, git remote host, CI workflows, host license (`LICENSE*`/`COPYING*` and package manifests), and any brownfield agent footprint (`AGENTS.md` / `agents.md`, `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`, `.agents/skills/*`, `.claude/skills/*`, and `skills-lock.json`), then summarizes existing rules, license compatibility advisories, recognized skill packs, and custom skills.
- **Saved preference profiles:** If you have saved profiles in `$XDG_CONFIG_HOME/reporig/profiles.json` (defaulting to `~/.config/reporig/profiles.json`), `/reporig` offers to apply one right away (adapting `e2eTool` and detected commands automatically) or run the full questionnaire.
- **Optional local scan:** When running the questionnaire, `/reporig` asks before scanning local harness files (`~/.claude/`, `~/.gemini/`, `~/.agents/`, `~/.codex/`, `~/.cursor/`) to tailor recommendations, then walks through a 3-stage funnel:

1. **Stage 1: Curated skills, line-item selection, and spines**
  1. **Lifecycle spines** (`0`, `1`, or multiple, with optional per-pack `selectedSkills` line-item filtering, plus custom `<owner>/<repo>` write-ins): `obra/superpowers`, `mattpocock/skills`, `addyosmani/agent-skills`, `EveryInc/compound-engineering-plugin`, and `garrytan/gstack` (filtered to its portable Markdown-only subset). Selecting 2 or more spines prompts stage ownership across any conflicting stages (`discoverySpec`, `taskBreakdown`, `implementation`, `codeReview`) and includes only winning stage skills plus non-overlapping utilities so competing `SKILL.md` triggers never collide.
  2. **Core and stack verification and craft packs** (all curated packs use permissive open-source licenses, auto-selected from detected repo signals with optional per-pack `selectedSkills`, plus custom `<owner>/<repo>` write-ins): **Core packs** cover universal security, prose craft, UI/motion polish, Core Web Vitals, adversarial testing, Playwright E2E, and web agent readability (`cloudflare/security-audit-skill`, `blader/humanizer`, `pbakaus/impeccable`, `emilkowalski/skills`, `anthropics/skills#frontend-design`, `addyosmani/web-quality-skills`, `timothyjordan/a14y`, `timothyjordan/testbotpro`, `currents-dev/playwright-best-practices-skill`); **Stack packs** cover open-technology stack craft with cloud deployment skills stripped (`vercel-labs/agent-skills#writing-guidelines`, `vercel-labs/agent-skills#react-web`, PostgreSQL choice between `supabase/agent-skills#postgres-best-practices` and `microsoft/postgres-skills#postgresql-best-practices`, `astral-sh/agent-plugins`, `samber/cc-skills-golang`, `morganlinton/BeautifulRust`, `callstackincubator/agent-skills`, `AvdLee/SwiftUI-Agent-Skill`). On open-source repositories, incompatible copyleft, ShareAlike, or non-commercial custom packs are flagged, and `skills.thirdPartyNotices` defaults to `"file"` to maintain `.agents/THIRD_PARTY_NOTICES.md` (with `"per-skill"` and `"none"` options).
2. **Stage 2: Agentic SDLC preset and mandatory gates**
  1. Pick one of 5 presets: `adversarial-zero-trust`, `adversarial-zero-trust-pr`, `spec-driven`, `test-driven`, or `lightweight`.
  2. Explicitly confirm the **PR and human verification gate** (`pr-with-test-plan`, `pr-green-then-test`, `local-test-before-pr`, `direct-or-fast`, or `custom`; selecting `adversarial-zero-trust-pr` sets `pr-green-then-test` automatically in one step), then accept or override individual cadence, E2E, autonomy, or plain-English writing rules.
3. **Stage 3: SDLC providers**
  1. Every rigged repository is configured universally across coding harnesses (`AGENTS.md`, optional `CLAUDE.md` bridge when `claudeBridge` is enabled, `.agents/skills/`, and `.claude/skills`) without asking developers to pick active harnesses.
  2. Confirm **Source/PRs** (`github`, `gitlab`, `bitbucket`, `git-only`, `custom`), **Issues** (`linear`, `github-issues`, `jira`, `local-markdown`, `none`, `custom`; when `linear` is selected, asks whether to include the bundled zero-dependency Linear CLI fallback for remote agents without MCP), **CI** (`github-actions`, `gitlab-ci`, `circleci`, `local-only`, `none`, `custom`), and **Specs/Plans** (`in-repo`, `linear-docs`, `notion`, `confluence`, `none`, `custom`).

In brownfield repositories, `/reporig` reconciles existing files safely before applying:

- **Progressive disclosure audit:** Runs `cli.mjs audit` and offers to deduplicate overlapping rules, update stale commands, extract inline wiki sections into Tier 2/3 files (`--write-reference`, `--write-scoped-agents`), and consolidate your Tier 1 header and `## Context map` (`--non-managed-header`, `--replace-claude-md`, and user-confirmed `--remove-legacy-files`), or preserve existing prose verbatim, or customize section by section.
- **Skill reconciliation:** Adopts overlapping pack skills cleanly in place (`--adopt-skills`), consolidates `.claude/skills/` (`--migrate-claude-skills`), and optionally prunes deselected pack skills (`--prune-skills`).
- **Validation, dry-run preview, and profile save:** Validates the draft JSON, runs `apply --dry-run` to preview file changes, pointer checks, line budgets, license warnings, and ESLint ignore hygiene, and then runs `apply`. Afterward, if no saved profile in `~/.config/reporig/profiles.json` already matches identically, `/reporig` offers to save your portable preferences for future repositories.

### Context evaluation (`/reporig-audit` or `/reporig audit`)

Run `/reporig-audit` (or `/reporig audit`) on any rigged or unrigged repository to evaluate Tier 1 (`AGENTS.md` line/byte/token budgets, inline wiki bloat, broken pointers, fragmented always-on files, and skill frontmatter metadata count), Tier 2 (`<subdir>/AGENTS.md`, glob-scoped rules, oversized `SKILL.md` bodies), Tier 3 (`.agents/references/*` and `docs/*` coverage), and open-source license compatibility / third-party attribution notices read-only and get concrete migration recommendations.

### Update Mode (when `.agents/reporig.json` is present)

1. Checks upstream skill updates and refreshes the included `timothyjordan/reporig` copy first when outdated so the latest engine rules run.
2. Runs `check-upgrades` to detect version changes, license compatibility or notice advisories, new options, and uninstalled optional curated packs (`availableOptionalPacks`), presenting recommendation changes as a line-item veto list and new choices in questionnaire format.
3. Asks whether to modify any workflow rules, gates, providers, or selected packs, including a selectable option to browse and add available optional curated packs. Builds draft configurations via `draft-upgrades` to a scratch file outside `.agents/reporig.json`, previews with `apply --dry-run`, and runs `apply --skip-skills` on workflow-only edits (or full `apply` when packs or notices change) to update `AGENTS.md`, `CLAUDE.md` (when `claudeBridge` is enabled), `.claude/skills`, `.agents/THIRD_PARTY_NOTICES.md`, and `.agents/references/`. If all recommendations are vetoed with zero manual edits, runs `ack-upgrades` to persist evaluated IDs without modifying files.
4. Updates remaining outdated skill packs via `update-skills`.

## Deterministic engine CLI reference

Always invoke `cli.mjs` through `node` (never as a bare script path). All repository subcommands default `--cwd` to the current working directory when omitted:

| Subcommand | Example invocation | Purpose |
|---|---|---|
| `inspect` | `node skills/reporig/scripts/cli.mjs inspect [--cwd <repo>]` | Scan stack, commands, git remote, CI, host license, brownfield instruction/skill footprint, and route `"setup"`, `"update"`, or `"invalid-config"`. |
| `audit` | `node skills/reporig/scripts/cli.mjs audit [--cwd <repo>]` | Evaluate Tier 1, Tier 2, and Tier 3 progressive disclosure budgets, inline wiki sections, broken pointers, unindexed docs, skill metadata footprint, and license compatibility read-only. |
| `preset` | `node skills/reporig/scripts/cli.mjs preset --id adversarial-zero-trust [--cwd <repo>]` | Emit a valid starter `reporig.json` populated from detected repo signals and smart skill defaults. |
| `validate` | `node skills/reporig/scripts/cli.mjs validate --config <path>` | Validate schema rules, multi-spine stage ownership, and secret-token exclusion (`exit 0` or `1`). |
| `apply` | `node skills/reporig/scripts/cli.mjs apply [--cwd <repo>] [--config <path>] [--dry-run] [--skip-skills] [--non-managed-header <path>] [--write-reference <name.md=path>] [--write-scoped-agents <dir=path>] [--replace-claude-md] [--adopt-skills <all\|csv>] [--migrate-claude-skills <all\|csv>] [--prune-skills <csv>] [--remove-legacy-files <csv>]` | Install/adopt/migrate/prune published skills + `reporig` + `reporig-audit`, maintain `.claude/skills`, splice or reconcile fenced `AGENTS.md`, and sync `CLAUDE.md`, `.agents/references/*`, `<subdir>/AGENTS.md`, `.gitignore`, legacy file cleanup, and `.agents/reporig.json`. |
| `check-upgrades` | `node skills/reporig/scripts/cli.mjs check-upgrades [--cwd <repo>]` | Evaluate pending upgrade advisories, line-item vetoes, and questionnaire items against current version. |
| `draft-upgrades` | `node skills/reporig/scripts/cli.mjs draft-upgrades [--cwd <repo>] --out <draft> [--accept <ids\|none>] [--veto <ids>] [--answer <k=v>]` | Apply accepted upgrades and questionnaire answers to a scratch draft JSON outside `.agents/reporig.json`. |
| `ack-upgrades` | `node skills/reporig/scripts/cli.mjs ack-upgrades [--cwd <repo>]` | Acknowledge evaluated upgrade IDs in `.agents/reporig.json` without modifying `AGENTS.md` or references. |
| `check-updates` | `node skills/reporig/scripts/cli.mjs check-updates [--cwd <repo>] [--self-url <url\|none>]` | Compare recorded `commitSha` values against upstream `HEAD` commits and report harness notes. |
| `update-skills` | `node skills/reporig/scripts/cli.mjs update-skills [--cwd <repo>] [--packs <a,b>] [--self-url <url\|none>]` | Re-clone outdated packs, prune upstream-removed skill folders, and update `commitSha` in `.agents/reporig.json`. |
| `profiles` | `node skills/reporig/scripts/cli.mjs profiles <list\|draft\|match\|save\|delete> [...]` | List, draft from, match against, save, or delete named preference profiles in `~/.config/reporig/profiles.json`. |

## Repository layout

### Source repository (`timothyjordan/reporig`)

```text
reporig/
├── plugin.json                        # Antigravity / generic plugin manifest
├── .claude-plugin/plugin.json         # Claude Code plugin manifest
├── package.json                       # npm package, reporig CLI bin, site build, and Node 20+ test runner
├── AGENTS.md                          # Dogfooded reporig AGENTS.md
├── CLAUDE.md                          # @AGENTS.md bridge
├── .agents/
│   ├── reporig.json                   # Dogfooded canonical manifest
│   └── references/                    # Architecture, demo video, and Linear fallback runbooks
├── skills/
│   ├── reporig/
│   │   ├── SKILL.md                   # Unified /reporig operational playbook
│   │   └── scripts/                   # Deterministic CLI, audit, catalog, schema, renderer, skill manager
│   └── reporig-audit/
│       └── SKILL.md                   # Read-only /reporig-audit context evaluation playbook
├── site/                              # reporig.dev Astro landing page, ALG endpoints, and demo recorder
└── tests/                             # Unit, integration, E2E, landing-site, and skill compliance suites
```

### Target repository artifacts (produced by `/reporig`)

```text
<target-repo>/
├── AGENTS.md                          # Maintainer top sections + <!-- reporig:start --> ... <!-- reporig:end -->
├── CLAUDE.md                          # Optional @AGENTS.md bridge (enabled by default; opt out via claudeBridge: false)
├── .claude/
│   └── skills -> ../.agents/skills    # Relative symlink (or copy fallback) when skills are included
└── .agents/
    ├── reporig.json                   # Committed workflow & skill pack manifest (never stores secrets)
    ├── references/                    # Created on demand (spine-precedence.md, playwright-e2e.md, linear-cli-shim.md, linear-cli.mjs)
    └── skills/
        ├── reporig/                   # Included /reporig skill + scripts
        ├── reporig-audit/             # Included /reporig-audit skill
        └── <skill-name>/              # Published upstream skill directories
```

## Development and verification

Run the built-in Node test suite:

```bash
npm test
```

Build the `reporig.dev` static site and run the full test suite including built HTML and ALG endpoint checks:

```bash
npm run build && REQUIRE_SITE_DIST=1 npm test
```

## Contributing and governance

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for local setup, commit conventions, curated skill pack criteria, and external contributor workflow (GitHub Issues and Pull Requests; no Linear account required). Project maintainership and decision-making are documented in [GOVERNANCE.md](GOVERNANCE.md), support channels in [SUPPORT.md](SUPPORT.md), and community expectations in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Security

Do not open public issues for security vulnerabilities. Report vulnerabilities privately via [GitHub Private Vulnerability Reporting](https://github.com/timothyjordan/reporig/security/advisories/new) as described in [SECURITY.md](SECURITY.md).

## License

`reporig` is licensed under the [Apache License 2.0](LICENSE). Attribution notices and modification disclosures for vendored third-party skills live in [.agents/THIRD_PARTY_NOTICES.md](.agents/THIRD_PARTY_NOTICES.md).

