# Reporig v1 Design Specification

**Date:** 2026-11-12
**Project:** `reporig` (`reporig.dev`, `github.com/timothyjordan/reporig`)
**Scope:** Project 1 of 3 (Core v1: `/reporig-setup`, `/reporig-update`, and deterministic workflow engine)

## 1. Intent and Why

Coding agents move fast, rationalize shortcuts under pressure, and differ across harnesses in how they load rules, skills, and external tools. Relying on raw model behavior or locking a team's workflow into one vendor's proprietary config creates fragile engineering habits.

`reporig` rigs any software repository with a portable, zero-trust workflow around coding agents:

1. **Zero trust in models:** Models are treated as untrusted authors and operators. Intent is captured before implementation, tests verify specifications rather than mirroring implementation bugs, blast-radius boundaries explicitly gate risky actions (dependencies, migrations, CI, secrets), and deterministic scripts handle `AGENTS.md` rendering and version checks instead of freehand LLM prose edits.
2. **Zero lock-in across harnesses and tools:** Workflows live inside the repository (`AGENTS.md`, `.agents/reporig.json`, `.agents/skills/`, `.agents/references/`) with lightweight bridges where a specific harness requires one (such as `CLAUDE.md` for Claude Code or a persistent CLI fallback when Antigravity runs in remote environments without local MCP servers). Any developer or agent cloning the repo gets the same rules and skills immediately.

### Multi-Project Roadmap

Per our brainstorming agreement, the broader vision is split into three sequential projects:

1. **Project 1 (this specification): `reporig` Core v1.** The `/reporig-setup` and `/reporig-update` skills, curated skill vendoring, industry-wide Agentic SDLC presets and overrides, SDLC provider and harness adapters (including the Antigravity remote Linear CLI fallback), and the zero-dependency Node.js deterministic engine.
2. **Project 2 (immediately following Core v1): Weekly Harness & Industry Radar.** Tracked source manifest (`radar/sources.json`), decision/rejection memory (`radar/decisions.md`), an Antigravity scheduled automation that posts weekly digest recommendations, and a maintainer triage skill that turns Agree/Disagree replies into tested PRs or logged rejections.
3. **Project 3 (v2): Cloud Infrastructure Rigging.** Integration with `timothyjordan/aistacks` to select cloud providers and vendor provider-specific infrastructure skills and rules.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals

- Provide `/reporig-setup` to configure greenfield or existing repositories via a lean 3-stage funnel:
  1. Curated boilerplate skill packs (lifecycle spines + verification and craft skills) vendored into `.agents/skills/`, with explicit conflict resolution when multiple spines are selected.
  2. Industry-grounded Agentic SDLC presets (*Adversarial Zero-Trust*, *Spec-Driven*, *Test-Driven*, *Lightweight*) across 6 dimensions, always confirming high-stakes PR/testing and issue gates while allowing granular overrides.
  3. Coding harnesses and SDLC tool providers (Source/PRs, Issues, CI, Specs/Docs) with auto-detected defaults and custom write-in support on every slot.
- Provide `/reporig-update` (and automatically vendor a copy of `reporig-update` into every rigged repo's `.agents/skills/`) to optionally revise workflow choices and deterministically check/update vendored skills against upstream git commits.
- Keep `AGENTS.md` within the ~150-line reliability ceiling by rendering concise rules inside a fenced block (`<!-- reporig:start -->` ... `<!-- reporig:end -->`), leaving human-written project sections outside the fence untouched, and placing detailed tool runbooks in `.agents/references/`.
- Ship with a working, zero-dependency Node.js Linear GraphQL CLI template and setup guide for Antigravity remote workspaces where no Linear MCP server is connected.
- Keep the repository private initially, structured cleanly for open-sourcing under Apache 2.0 later.

### Non-Goals (Core v1)

- Cloud infrastructure detection or skill installation (`timothyjordan/aistacks` is v2).
- Building the scheduled Weekly Radar sidecar and triage skill (Project 2).
- Publishing a standalone interactive terminal TUI to npm in v1 (`reporig` is reserved on npm and `reporig.dev` is purchased so a standalone CLI wrapper can ship later without renaming).
- Mutating global machine plugin configs automatically (except when an agent executes a user-approved runtime bootstrap rule such as the Antigravity Linear CLI shim).

### Anti-Goals

- **Context-rotting "kitchen sink" `AGENTS.md` files:** Never dump 400-line essays, static file trees, or formatting rules already enforced by Prettier/ESLint/compilers into `AGENTS.md`.
- **Non-deterministic updates:** Never let the LLM rewrite `AGENTS.md` by hand during `/reporig-update` or alter human-authored content outside `<!-- reporig:start -->` ... `<!-- reporig:end -->`.
- **Ambiguous workflow spines:** Never install two lifecycle spines (`superpowers`, `mattpocock/skills`, `addyosmani/agent-skills`) without writing explicit phase-ownership rules into `AGENTS.md`.
- **Leaked secrets:** Never write API keys or tokens into `AGENTS.md`, `.agents/reporig.json`, or any git-tracked file.

## 3. Constraints

- **Runtime:** Node.js 20+ (built-in standard library only: `node:fs`, `node:path`, `node:child_process`, `node:crypto`, `node:url`, `node:test`) and `git` CLI. Zero runtime `dependencies` in `package.json`.
- **Instruction budget:** The generated `<!-- reporig:start -->` ... `<!-- reporig:end -->` block must stay at or below 110 lines (target 60 to 95 lines). If total `AGENTS.md` length exceeds 160 lines (or 20 KB, well inside Antigravity's 24 KB rule file cap), the engine emits a budget warning recommending pointer extraction.
- **Prose style:** Both `reporig`'s own docs/templates and its default generated writing-style rule use plain, direct English with no buzzwords, no em dashes, and no spaced hyphens (` - ` or ` -- `) used as sentence punctuation.
- **Cross-harness invocation:** Bundled scripts must always be invoked through an explicit interpreter (`node <skill-dir>/scripts/cli.mjs ...`), never by bare executable bit, since plugin packagers in some harnesses strip `+x` permissions.

## 4. Approaches Considered

1. **Pure Markdown Skills (`SKILL.md` + template snippets):** Zero code, fast to draft, but leaves `AGENTS.md` splicing, line-budget enforcement, schema validation, and SHA version checking to model improvisation. Rejected because non-deterministic output violates `reporig`'s zero-trust premise.
2. **Thin Skills + Deterministic Zero-Dependency Node Engine (Selected):** `SKILL.md` owns conversational judgment (repo discovery confirmation, funnel interview, write-ins, spine conflict answers), writes `.agents/reporig.json`, and calls a bundled zero-dependency Node CLI (`cli.mjs`) to validate config, render fenced `AGENTS.md` + `.agents/references/`, vendor skills into `.agents/skills/`, and check/apply upstream updates. Chosen by user because it enforces byte-for-byte determinism across harnesses, is unit-testable, and stays self-contained in git without requiring an npm publish pipeline first.
3. **Standalone Published npm TUI + Thin Skill Wrapper:** Good for non-agent terminal users, but requires maintaining an external published package immediately and handles freeform write-ins and nuanced conflict resolution worse than an agent interview. Deferred as an optional future distribution layer.

## 5. Architecture and Repository Structure

### 5.1 `reporig` Source Repository Layout

This repository itself is `github.com/timothyjordan/reporig` (migrated from the initial empty `timothyjordan/skills` remote), housing `reporig-setup`, `reporig-update`, and future `reporig` skills at the root. All install docs (`npx skills add timothyjordan/reporig`), plugin manifests, and `/reporig-update` self-update checks target `https://github.com/timothyjordan/reporig.git`.

*(Author's call on internal layout and engine syncing)*: Because tools like `npx skills add --copy` copy individual `skills/<name>/` subdirectories rather than the whole repo root, each skill folder must contain its own `scripts/` runtime. To avoid maintaining duplicate copies by hand, canonical code lives in `engine/` at the repo root and a deterministic sync/check script copies `engine/` into `skills/reporig-setup/scripts/` and `skills/reporig-update/scripts/` (enforced by tests).

```text
reporig/
├── plugin.json                        # Antigravity / generic plugin manifest ("name": "reporig")
├── .claude-plugin/
│   └── plugin.json                    # Claude Code plugin manifest for parity
├── package.json                       # Private workspace scripts (`test`, `sync`, `check`); 0 runtime deps
├── AGENTS.md                          # Dogfooded reporig AGENTS.md
├── CLAUDE.md                          # `@AGENTS.md`
├── README.md                          # Setup & usage across Claude Code, Antigravity, Codex, Cursor
├── engine/
│   ├── cli.mjs                        # CLI entrypoint: inspect | validate | apply | check-updates | update-skills
│   ├── catalog.mjs                    # Curated skills, SDLC presets, dimensions, providers, harness rules
│   ├── schema.mjs                     # Validator, defaults filler, and schema migrator for reporig.json
│   ├── inspect.mjs                    # Deterministic repo scanner (languages, scripts, CI, remotes, existing files)
│   ├── render-agents-md.mjs           # Fenced AGENTS.md renderer, initial scaffolder, and line-budget checker
│   ├── render-references.mjs          # Renders `.agents/references/*.md` and copies `linear-cli.mjs` when needed
│   ├── skills-manager.mjs             # Clones/copies upstream skill packs into `.agents/skills/`, tracks SHAs
│   └── templates/
│       └── linear-cli.mjs             # Zero-dependency Node.js GraphQL CLI for Linear (`#!/usr/bin/env node`)
├── skills/
│   ├── reporig-setup/
│   │   ├── SKILL.md                   # Slash command `/reporig-setup`
│   │   └── scripts/                   # Synced mirror of `engine/`
│   └── reporig-update/
│       ├── SKILL.md                   # Slash command `/reporig-update`
│       └── scripts/                   # Synced mirror of `engine/` (also vendored into target repos)
├── scripts/
│   └── sync-engines.mjs               # Copies `engine/` -> `skills/*/scripts/` and `--check` mode for CI/tests
└── tests/
    ├── schema.test.mjs
    ├── inspect.test.mjs
    ├── render-agents-md.test.mjs
    ├── render-references.test.mjs
    ├── skills-manager.test.mjs
    ├── linear-cli.test.mjs
    └── sync-engines.test.mjs
```

*(Author's call on skill naming)*: Naming the skills `reporig-setup` (`/reporig-setup`) and `reporig-update` (`/reporig-update`) rather than generic `setup` or `update` prevents silent namespace collisions in harnesses where all installed plugins share one flat skill namespace, while grouping both commands together when a user types `/reporig` in autocomplete.

### 5.2 Target Repository Layout (Produced in User Projects)

```text
<target-repo>/
├── AGENTS.md                          # Human-owned top sections + `<!-- reporig:start --> ... <!-- reporig:end -->`
├── CLAUDE.md                          # Generated ONLY if `claude-code` is selected (`@AGENTS.md`)
└── .agents/
    ├── reporig.json                   # Canonical state manifest (committed to git; never contains secrets)
    ├── references/                    # Created on demand only for active complex workflows
    │   ├── spine-precedence.md        # Present when >1 lifecycle spine is installed
    │   ├── testbotpro-workflow.md     # Present when testbotpro is installed
    │   ├── playwright-e2e.md          # Present when Playwright E2E rules are enabled
    │   ├── linear-antigravity-shim.md # Present when Linear + Antigravity are both selected
    │   └── linear-cli.mjs             # Bundled Linear CLI script for Antigravity remote fallback
    └── skills/
        ├── reporig-update/            # Always vendored so collaborators have `/reporig-update` on clone
        └── <skill-dir>/               # Flat skill directories copied from selected upstream skill packs
```

## 6. Funnel Design and Domain Model

### 6.1 Step 0: Repo Inspection (`cli.mjs inspect`)

Before asking questions, `reporig-setup` runs `node <skill-dir>/scripts/cli.mjs inspect --cwd <repo>` and receives JSON describing:

- `projectName`: inferred from `package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, or folder name.
- `languages`: detected set (`js-ts`, `python`, `go`, `rust`, `ruby`, `java`, `other`).
- `hasFrontendUi`: `true` if HTML/CSS/React/Vue/Svelte/Next/Vite/Astro/iOS/Android signals exist.
- `hasWebSurface`: `true` if web app or public docs surface exists.
- `packageManager`: `pnpm` | `npm` | `yarn` | `bun` | `uv` | `poetry` | `pip` | `cargo` | `go` | `make` | `unknown`.
- `commands`: detected commands for `install`, `dev`, `build`, `lint`, `typecheck`, `testUnit`, `testE2e`.
- `gitRemoteHost`: `github` | `gitlab` | `bitbucket` | `other` | `none`.
- `ciProvider`: `github-actions` | `gitlab-ci` | `circleci` | `none`.
- `existingFiles`: flags and metadata for `AGENTS.md` (exists, hasReporigFence, lineCount), `CLAUDE.md`, `.agents/reporig.json`, `.eslintignore` / `eslint.config.*`, `.gitignore`.
- `installedSkills`: directories currently inside `.agents/skills/`.

If `.agents/reporig.json` already exists when `/reporig-setup` is invoked, the skill informs the user and switches cleanly to the `/reporig-update` flow unless the user explicitly asks for a fresh reset.

### 6.2 Stage 1: Curated Skill Packs & Multi-Spine Conflict Resolution

Skills are presented in two buckets with smart defaults derived from `inspect`:

#### Bucket A: Lifecycle Spines (0, 1, or multiple + custom write-in)
- `obra/superpowers` (**Recommended default**): Brainstorming, specs, implementation plans, TDD, systematic debugging, verification before completion.
- `mattpocock/skills`: `/grill-with-docs`, `/to-spec`, `/to-tickets`, TDD `/implement`, `/code-review`.
- `addyosmani/agent-skills`: Define, plan, incremental build, verify, security/perf review, ship gates.
- Custom GitHub `<owner>/<repo>` spine pack (write-in).

**Multi-Spine Conflict Resolution:** If the user selects two or more lifecycle spines, the agent asks how they want to assign ownership across the four overlapping lifecycle stages (offering `superpowers` as default lead where selected):
1. **Discovery & Spec Authoring** (e.g., `superpowers:brainstorming` vs `mattpocock:grill-with-docs` + `to-spec` vs `addyosmani` define)
2. **Task / Ticket Breakdown** (e.g., `superpowers:writing-plans` vs `mattpocock:to-tickets` vs `addyosmani` plan)
3. **Implementation & Testing Loop** (e.g., `superpowers:test-driven-development` / `subagent-driven-development` vs `mattpocock:implement` vs `addyosmani` build)
4. **Code Review & Pre-Ship Audit** (e.g., `superpowers:requesting-code-review` vs `mattpocock:code-review` vs `addyosmani` review/ship)

The answers populate `skills.spinePrecedence` in `.agents/reporig.json`, generating a concise precedence rule in `AGENTS.md` and full routing details in `.agents/references/spine-precedence.md`.

*(Author's call on multi-spine vendoring & collisions)*: When multiple spines are selected, `catalog.mjs` maps each curated spine's skills to the four stages above plus a shared `utility` bucket (for non-overlapping helpers like `systematic-debugging`). `skills-manager.mjs` vendors **only** the skills belonging to stages each spine won (plus its `utility` skills), rather than dumping 40+ competing auto-triggered `SKILL.md` descriptions into `.agents/skills/` or colliding on shared names like `test-driven-development`. If two kept skills from different packs ever still share a directory name, the secondary pack's folder and frontmatter `name` are prefixed (`<packSlug>-<skillName>`) so packs never overwrite or orphan each other's files.

#### Bucket B: Verification & Craft Skills (multi-select + custom write-in)
- `timothyjordan/testbotpro` (default ON when `js-ts` is detected): Spec-derived black-box adversarial, property, and E2E test generation via clean subagents.
- `pbakaus/impeccable` (default ON when `hasFrontendUi` is `true`): UI/UX design craft floor, critique, layout/typography/a11y polish.
- `timothyjordan/a14y` (default ON when `hasWebSurface` is `true`): Agent-readability checks (`llms.txt`, semantic HTML, markdown mirrors).
- Custom GitHub `<owner>/<repo>` skill(s) (write-in).

### 6.3 Stage 2: Developer Profile Presets & 6 Agentic SDLC Dimensions

The user picks one of four presets, which populates all 6 SDLC dimensions with lean, industry-backed defaults:

| Dimension | `adversarial-zero-trust` | `spec-driven` | `test-driven` | `lightweight` |
|---|---|---|---|---|
| **1. Intent & Planning** | Written spec + plan approved before non-trivial code | Written spec + plan approved before non-trivial code | Failing test defines behavior; written plan for multi-file changes | Direct implementation; brief plan only on multi-component changes |
| **2. Verification & Oracle** | Spec-only black-box oracle (`testbotpro` in JS/TS; spec-first review elsewhere), E2E for UI changes, strict lint + typecheck before commit | Unit + integration/E2E tests covering spec acceptance criteria, strict lint + typecheck before commit | Strict Red-Green-Refactor loop before implementation code, strict lint + typecheck before commit | Run project test/lint/typecheck commands before commit; add tests for core logic and bug fixes |
| **3. Autonomy Boundaries** | Full 3-tier `Always` / `Ask First` / `Never` (see below) | Full 3-tier `Always` / `Ask First` / `Never` | Full 3-tier `Always` / `Ask First` / `Never` | Essential safety boundaries (secrets, destructive git, sibling repos, lockfiles) |
| **4. Git, PR & Merge Gate** | Feature branch, commit per task, push when complete, PR + human approval gate | Feature branch, commit per task, push when complete, PR + human approval gate | Feature branch, small green commits, PR + human approval gate | Feature branch (or trunk override), commit logical units, ask before merge/push to main |
| **5. Issue Lifecycle** | `all-work` (`Todo` -> `In Progress` -> `In Review` -> `Done`, exact IDs only) | `features-and-bugs` (track per feature/PR) | `existing-only` (link/update existing tickets) | `none` |
| **6. Docs & Writing Style** | Plain English, no buzzwords, no em dashes, specs in repo | Plain English, no buzzwords, no em dashes, specs in repo | Concise commit/PR notes, plain English | Concise plain English |

#### Default 3-Tier Autonomy Boundaries (for Zero-Trust, Spec-Driven, and Test-Driven)
- **Always (autonomous):** Run local tests, typechecks, linters, and read-only repo inspection.
- **Ask first (human gate):** Installing new third-party dependencies, editing existing/applied database migrations or public API contracts, modifying CI/CD workflows or deploy configs, and touching any sibling or external repository.
- **Never (hard stops):** Committing or printing `.env` files, tokens, or secrets; hand-editing lockfiles or generated directories instead of running the generator/package manager; weakening or deleting failing spec tests to make a build green without user triage; force-pushing or committing directly to `main`.

#### Explicit High-Stakes Gate Confirmation + Optional Customization
After selecting a preset, the interview displays the preset's summary and **always explicitly asks** the user to pick their **PR & Human Verification Gate** (since teams vary sharply here even within the same preset):

1. `pr-with-test-plan` *(Recommended general default)*: Push feature branch when automated checks pass, open PR with step-by-step verification instructions in the description, and never merge without explicit human approval.
2. `local-test-before-pr`: Push branch, provide step-by-step local test instructions (starting dev server when applicable), and treat opening a PR (`gh pr create`) as a gated action requiring explicit per-PR human sign-off on that test run, followed by explicit approval before merge.
3. `direct-or-fast`: Commit on branch (or main if configured) and ask before pushing/merging without mandatory PR ceremony.
4. `custom`: User write-in policy.

The user can then either accept the remaining preset defaults in one click or customize any individual dimension (issue granularity, commit/push cadence, E2E framework such as Playwright, custom `Ask First` / `Never` paths, or toggling the no-em-dash writing rule).

### 6.4 Stage 3: Coding Harnesses & SDLC Tool Providers

Every slot supports multiple popular options plus a `custom` write-in string:

1. **Coding Harnesses (multi-select, at least 1):**
   - `claude-code`
   - `antigravity`
   - `codex`
   - `cursor`
   - `github-copilot`
   - Custom write-in (`{ id: "custom", name: "...", notes: "..." }`)
2. **Source Control & PR Provider:**
   - `github` (auto-selected if `gitRemoteHost === "github"`)
   - `gitlab` (auto-selected if `gitRemoteHost === "gitlab"`)
   - `bitbucket` (auto-selected if `gitRemoteHost === "bitbucket"`)
   - `git-only`
   - Custom write-in
3. **Issue Tracker:**
   - `linear` (prompts optionally for default Linear team/project name or "ask per project")
   - `github-issues`
   - `jira`
   - `local-markdown` (tracks tasks in `docs/issues/` or `TODO.md`)
   - `none`
   - Custom write-in
   *(If the user chooses an Issue Tracker while `lightweight` preset defaulted Issue Lifecycle to `none`, or chooses `none` while a preset defaulted to `all-work`, the interview reconciles Issue Lifecycle cadence right there.)*
4. **CI Pipeline:**
   - Auto-detected (`github-actions`, `gitlab-ci`, `circleci`, `local-only`, or custom write-in), confirmed in one step.
5. **Specs & Plans Home:**
   - `in-repo` (defaults to `docs/superpowers/specs/` and `docs/superpowers/plans/` when `obra/superpowers` is installed as primary spine, otherwise `docs/specs/` and `docs/plans/`)
   - `linear-docs`, `notion`, `confluence`, or custom write-in.

## 7. Harness & Provider Adapter Rules

`engine/catalog.mjs` maps `(harnesses, providers, skills)` combinations into deterministic artifacts:

### 7.1 Harness Bridges

- **Claude Code (`claude-code`):**
  - If `CLAUDE.md` does not exist, create `CLAUDE.md` containing `@AGENTS.md\n`.
  - If `CLAUDE.md` already exists and does not reference `AGENTS.md`, prepend `@AGENTS.md\n\n` while keeping all existing `CLAUDE.md` content intact.
- **Antigravity (`antigravity`), Codex (`codex`), Cursor (`cursor`), Copilot (`github-copilot`):**
  - Read `AGENTS.md` and `.agents/skills/` natively.
- **Linter/Tool Ignore Hygiene (JS/TS repos):**
  - If `eslint.config.*` exists and does not ignore `.agents/`, `apply` warns the agent to add `.agents/**` to ESLint `ignores` (with user confirmation) so vendored skill scripts never trip project lint rules.
  - Ensures `.gitignore` ignores `.env*` (except `.env.example`) if not already ignored.

### 7.2 Provider Rules & The Antigravity Remote Linear Fallback

- **GitHub (`github`):** Uses GitHub MCP tools or `gh` CLI (`gh pr create`, `gh pr checks`, `gh issue`).
- **GitLab (`gitlab`):** Uses GitLab MCP tools or `glab` CLI (`glab mr create`, `glab ci status`).
- **Jira (`jira`):** Uses Atlassian MCP / Teamwork Graph CLI or user-specified Jira CLI.
- **Linear (`linear`):**
  - General rule in `AGENTS.md`: Track issues (`Todo` -> `In Progress` -> `In Review` -> `Done` when `all-work` is chosen, or configured cadence) via Linear MCP server or CLI; reference Linear issue IDs in commits/PRs only when that commit/PR directly addresses them.
  - **Linear + Antigravity Specific Rule:** When both `linear` and `antigravity` are active:
    1. `AGENTS.md` adds a concise 3-line directive pointing to `.agents/references/linear-antigravity-shim.md` whenever no Linear MCP server is connected in the session.
    2. `render-references.mjs` writes `.agents/references/linear-cli.mjs` (a complete, tested, zero-dependency Node.js GraphQL client targeting `https://api.linear.app/graphql`) and `.agents/references/linear-antigravity-shim.md` instructing the Antigravity agent to:
       - Resolve `APP_DATA_DIR="${ANTIGRAVITY_APP_DATA_DIR:-$HOME/.gemini/jetski}"` and ensure `<APP_DATA_DIR>/bin` is on `PATH` in `~/.bashrc`.
       - Check whether `<APP_DATA_DIR>/bin/linear` and `<APP_DATA_DIR>/linear-token` (or `$LINEAR_API_KEY`) already exist.
       - If `<APP_DATA_DIR>/bin/linear` does not exist, copy `.agents/references/linear-cli.mjs` to `<APP_DATA_DIR>/bin/linear` (`chmod +x` if permitted by the filesystem). `linear-cli.mjs` implements the exact contract expected by existing remote sessions:
         - `linear auth-key <lin_api_...>` (verifies key with `viewer { id name email }` and writes `<APP_DATA_DIR>/linear-token`)
         - `linear me` / `linear whoami`
         - `linear teams [--json]`
         - `linear projects [--json]`
         - `linear states [--team <KEY>] [--json]`
         - `linear issues | list [--project <name-or-id>] [--team <KEY>] [--state <state-name>] [--assignee <me|email|id>] [--limit <n>] [--json]`
         - `linear view <ISSUE-ID> [--json]` (identifier, title, URL, state, team, project, assignee, branchName, description, comments)
         - `linear create --title <text> [--description <text>] [--description-file <path>] [--project <name-or-id>] [--team <KEY>] [--state <name>] [--assignee <me|none|id>] [--priority <0-4>] [--parent <ISSUE-ID>] [--json]` (defaults `--state "Todo"` and `--assignee "me"`, inferring team from project when omitted)
         - `linear state <ISSUE-ID> "<state-name>"` (case-insensitive state lookup on the issue's team)
         - `linear update <ISSUE-ID> [--state <name>] [--title <text>] [--description <text>] [--project <name-or-id>] [--assignee <me|none|id>] [--priority <0-4>] [--json]`
         - `linear comment <ISSUE-ID> "<text>"`
         - `linear graphql "<query>" ['{"var":"val"}']`
       - If neither `$LINEAR_API_KEY` nor `<APP_DATA_DIR>/linear-token` is present, **ask the user in chat for their Linear API key** (`lin_api_...`) and run `linear auth-key <USER_PROVIDED_KEY>` (never hardcode any key).
       - Register a persistent `linear` skill: use Antigravity's `save_skill` tool (`overwrite: true`) when available in the remote harness, or write `~/.gemini/config/skills/linear/SKILL.md` as a local fallback *(Author's call on fallback path)*, documenting `<APP_DATA_DIR>/bin/linear` and the `Todo` -> `In Progress` -> `In Review` -> `Done` workflow.
       - Verify setup by running `linear me` and `linear projects`.

### 7.3 `testbotpro` Integration Rule (when `timothyjordan/testbotpro` is selected)

- `AGENTS.md` gets a crisp 4-line rule (spec-only test oracle in JS/TS, clean subagents when harness supports `cleanSubagent: true` and honest advisory notice otherwise, commit specs + generated Vitest/Playwright tests, follow `.agents/references/testbotpro-workflow.md`).
- `.agents/references/testbotpro-workflow.md` holds the full step-by-step `spec` -> `plan` -> `requests` -> `judge` -> `classify` -> `report` workflow and optional catches log format (`~/.agents/testbotpro-wins.md`), keeping `AGENTS.md` lean.

## 8. `.agents/reporig.json` Schema

```json
{
  "schemaVersion": 1,
  "reporigVersion": "0.1.0",
  "updatedAt": "2026-11-12T12:00:00.000Z",
  "project": {
    "name": "my-app",
    "description": "Short 1-2 sentence repo summary",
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
  "harnesses": ["claude-code", "antigravity"],
  "customHarnesses": [],
  "sdlc": {
    "preset": "adversarial-zero-trust",
    "intentPlanning": "spec-and-plan",
    "verificationOracle": "adversarial-spec-oracle",
    "e2eTool": "playwright",
    "commitCadence": "per-task",
    "pushCadence": "when-all-tasks-complete",
    "prGate": "local-test-before-pr",
    "mergeGate": "explicit-user-approval",
    "issueCadence": "all-work",
    "autonomy": {
      "askFirst": [
        "new-dependencies",
        "existing-migrations-and-contracts",
        "ci-and-deploy-configs",
        "other-repositories"
      ],
      "never": [
        "secrets-and-env-files",
        "hand-edit-lockfiles-or-generated",
        "weaken-spec-tests-without-triage",
        "commit-or-force-push-main"
      ],
      "protectedPaths": []
    },
    "writingStyle": {
      "plainEnglish": true,
      "noEmDashes": true
    }
  },
  "providers": {
    "source": { "id": "github", "customName": null, "notes": null },
    "issues": { "id": "linear", "projectHint": null, "customName": null, "notes": null },
    "ci": { "id": "github-actions", "customName": null, "notes": null },
    "specs": {
      "id": "in-repo",
      "specsDir": "docs/superpowers/specs",
      "plansDir": "docs/superpowers/plans",
      "customName": null
    }
  },
  "skills": {
    "packs": [
      {
        "source": "obra/superpowers",
        "url": "https://github.com/obra/superpowers.git",
        "kind": "spine",
        "installedDirs": ["brainstorming", "writing-plans", "test-driven-development"],
        "commitSha": "abc1234",
        "installedAt": "2026-11-12T12:00:00.000Z"
      },
      {
        "source": "timothyjordan/testbotpro",
        "url": "https://github.com/timothyjordan/testbotpro.git",
        "kind": "verification",
        "installedDirs": ["testbotpro"],
        "commitSha": "def5678",
        "installedAt": "2026-11-12T12:00:00.000Z"
      }
    ],
    "spinePrecedence": null
  }
}
```

## 9. Deterministic `AGENTS.md` Fencing and Skill Management

### 9.1 `AGENTS.md` Rendering Rules (`render-agents-md.mjs`)

1. **No existing `AGENTS.md`:** Generates:
   - Header explaining closest-file-wins precedence and direct user override.
   - Human-owned `## This project` (summary + command table + spec/test locations) and `## Repo boundaries` (seeded with any detected generated/migration paths).
   - Managed fence `<!-- reporig:start -->` ... `<!-- reporig:end -->` containing `## Workflow rules`, `## Autonomy boundaries`, `## Tooling & references`, and (if enabled) `## Writing style`.
2. **Existing `AGENTS.md` WITH `<!-- reporig:start -->` ... `<!-- reporig:end -->`:**
   - Replaces **only** the substring between `<!-- reporig:start -->` and `<!-- reporig:end -->`.
   - Every character outside those two markers is preserved byte-for-byte.
   - Rejects malformed fences (e.g., `start` without `end`, or multiple `start` markers) with a descriptive error rather than guessing.
3. **Existing `AGENTS.md` WITHOUT markers:**
   - Preserves 100% of the existing file above, appends two newlines plus the `<!-- reporig:start -->` ... `<!-- reporig:end -->` block, and returns `appendedToUnfencedFile: true` so the skill prompts the user to review for any overlapping rules in their top section.

### 9.2 Skill Vendoring and `/reporig-update` Engine (`skills-manager.mjs`)

*(Author's call on vendoring transport)*: Using `git clone --depth 1 <repoUrl> <tempDir>` directly in `skills-manager.mjs` (rather than shelling out exclusively to `npx skills add`) gives us exact upstream commit SHAs (`git rev-parse HEAD`), avoids npm registry prompts or symlink quirks across harnesses, works uniformly for single-skill repos (root `SKILL.md` or `skills/<name>/SKILL.md`) and multi-skill packs (`skills/*/SKILL.md` or `.agents/skills/*/SKILL.md`), and allows clean pack removal/replacement via `installedDirs`. If a repo also has a `skills-lock.json` managed outside `reporig`, `check-updates` additionally reports `npx skills check` status when `npx` is available.

**Skill discovery rule inside a cloned upstream pack *(Author's call on categorized pack layout)*:**
1. Search recursively under `skills/**/SKILL.md` (supporting both flat packs like `obra/superpowers` and categorized packs like `mattpocock/skills` which nests `skills/engineering/*` and `skills/productivity/*`), automatically skipping `deprecated/`, `in-progress/`, `archive/`, `examples/`, `tests/`, `node_modules/`, and `.git/`, plus respecting any pack-specific `includePaths` / `excludePaths` declared in `catalog.mjs` (for `mattpocock/skills`, defaulting to `skills/engineering/**`). Each discovered skill directory is flattened into `.agents/skills/<skill-dir-name>/`.
2. Else search recursively under `.agents/skills/**/SKILL.md` or `.claude/skills/**/SKILL.md` with the same exclusions.
3. Else if root `SKILL.md` exists, install into `.agents/skills/<frontmatter-name-or-repo-name>/` (excluding `.git/`, `node_modules/`, and test fixtures).

**`/reporig-update` Execution Flow:**
1. Run `cli.mjs inspect` and load `.agents/reporig.json`.
2. Display current workflow summary and ask: *"Do you want to change any part of your workflow, providers, harnesses, or selected skills?"*
3. If **Yes**, ask which area(s) to change, walk through only those questions, validate and apply updated `.agents/reporig.json` (installing newly added packs and removing deselected packs' `installedDirs`), and show the `AGENTS.md` diff.
4. Whether **Yes** or **No**, run `cli.mjs check-updates`:
   - Queries `git ls-remote <url> HEAD` for every pack in `skills.packs` plus `timothyjordan/reporig` (for the vendored `reporig-update` skill, when remote is reachable).
   - Checks active harness plugin status where read-only inspection is available (e.g., Antigravity local language server inventory if running in Antigravity, or `claude plugin list` if running in Claude Code) and reports advisory notes.
5. Present any available updates (`pack`, `currentSha` -> `remoteSha`) and, on user confirmation, run `cli.mjs update-skills` to refresh outdated `.agents/skills/` directories and update `commitSha` + `updatedAt` in `.agents/reporig.json`.

## 10. Verification & Testing Strategy for `reporig` Itself

Because `reporig` teaches zero-trust verification, v1 must dogfood it:

1. **Deterministic Engine Unit & Integration Tests (`node --test` + `testbotpro` where applicable):**
   - `schema.test.mjs`: Valid/invalid `reporig.json` payloads, write-in providers, multi-spine validation.
   - `inspect.test.mjs`: Fixture repos (Node/pnpm/Vite/Playwright, Python/uv, Go, existing fenced vs unfenced `AGENTS.md`).
   - `render-agents-md.test.mjs`: Byte-for-byte preservation of human text outside fences, malformed-fence rejection, line-budget enforcement (< 110 managed lines across worst-case config), zero em dashes in rendered output, all 4 presets + gate permutations.
   - `render-references.test.mjs` & `linear-cli.test.mjs`: Mocked GraphQL server verifying `linear-cli.mjs` subcommands (`auth-key`, `me`, `projects`, `states`, `issues`, `view`, `create`, `state`, `update`, `comment`, `graphql`) and token storage.
   - `skills-manager.test.mjs`: Local bare git fixture repos testing single-skill install, multi-skill pack install, `check-updates` after an upstream commit, `update-skills` replacing renamed/removed skills cleanly, and pack deselection cleanup.
   - `sync-engines.test.mjs`: Verifies `skills/reporig-setup/scripts/` and `skills/reporig-update/scripts/` match `engine/` byte-for-byte.
2. **Subagent Skill TDD (`superpowers:writing-skills` discipline):**
   - Run baseline and with-skill subagent scenarios on `/reporig-setup` (greenfield + existing `AGENTS.md` + multi-spine conflict + Linear/Antigravity) and `/reporig-update` (workflow edit + upstream skill update check) to ensure agents follow the funnel and invoke `cli.mjs` rather than hand-editing files.

## 11. Left to the Builder

- Exact CLI argument parsing helper structure inside `engine/cli.mjs`.
- Exact markdown wording of individual bullet lines inside `render-agents-md.mjs` and `.agents/references/*.md`, provided they obey all schema semantics, line-budget caps, and the no-em-dash plain-English constraint.
- Local temp-directory cleanup details in `skills-manager.mjs`.
