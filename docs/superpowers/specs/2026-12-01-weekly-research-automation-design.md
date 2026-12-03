# Weekly Research Automation and Linear CLI Enhancements Design

**Issue:** `TJ-1969`
**Date:** 2026-12-01
**Status:** Approved

## Intent and Why

`reporig` curates workflow spines, craft and verification skill packs, and `AGENTS.md` conventions across rapidly moving AI coding harnesses. Left to manual checks, the catalog drifts (upstream repos archive, rename skill paths, or add new skills) and `reporig`'s own architecture falls behind evolving harness conventions.

The goal is a recurring weekly Antigravity automation that acts as a dedicated research maintainer for `reporig`. Each week it audits the existing catalog, searches for high-signal new skills and spines, tracks harness and `AGENTS.md` best practices, and monitors adjacent tools. Whenever it finds actionable improvements or architectural questions worth considering, it files right-sized Linear issues for human triage.

## Goals, Non-Goals, and Anti-Goals

### Goals
1. Run an automated weekly research loop via an Antigravity scheduled automation, hosted in a private repository (`timothyjordan/reporig-internal`).
2. Cover four research tracks every week:
   - **Catalog health:** broken URLs, archived or stale repos, `includePaths` drift, and notable new skills added inside existing packs in `skills/reporig/scripts/catalog.mjs`.
   - **New skills and spines:** high-craft, portable `SKILL.md` skills and workflow spines that fill real gaps in `catalog.mjs`.
   - **Harness and `AGENTS.md` best practices:** changes in how AI coding harnesses (Antigravity, Claude Code, Codex, Cursor, Gemini CLI, and peers) load `AGENTS.md`, skills, hooks, and rules, plus evolving context-engineering guidance.
   - **Competitive and adjacent tools:** patterns from similar repo-rigging or agent-config tools worth adopting or deliberately avoiding.
3. Produce clean Linear output in the `reporig` project:
   - When a run has one or more recommendations, create **one weekly parent issue** and **one child issue per recommendation**, all in state `Todo`, project `reporig`, with the `triage` label.
   - Support both actionable change issues and discussion/options-selection issues, each scoped to a reasonable unit of work.
   - When a run has zero recommendations, create no Linear issues.
4. Maintain cross-week memory in `timothyjordan/reporig-internal` so runs do not repeat work, re-suggest dismissed ideas, or disappear silently on zero-recommendation weeks.
5. Fix two gaps in `timothyjordan/reporig`'s bundled `linear-cli.mjs` (GraphQL complexity failure on `projects` lookup and missing `--label` support) and ensure `/reporig update` on other rigged repositories picks up the updated `linear-cli.mjs` and `linear-cli-shim.md` automatically.

### Non-Goals
1. Generalizing scheduled research into a `/reporig` feature that rigs target repositories. This automation is strictly internal to maintaining `reporig`.
2. Having the weekly automation edit `timothyjordan/reporig` code or open pull requests directly. Its deliverable is Linear triage issues plus its own research report and ledger in `reporig-internal`.
3. Building a GitHub Actions cron workflow with external LLM API keys.

### Anti-Goals
1. **Ticket spam:** Filing low-conviction hype repos, minor tweaks, or unvetted skills that create triage fatigue.
2. **Duplicate or zombie recommendations:** Re-filing issues that are already open, completed, or canceled in Linear, or re-suggesting candidates previously dismissed in the ledger without a material new reason.
3. **Empty weekly parent issues:** Creating a weekly parent Linear issue when there are zero recommendations.
4. **Secret or private-data leakage:** Printing Linear API keys, committing secrets, or leaking private `reporig-internal` notes into the public `reporig` repository.

## Constraints

1. **Zero external npm runtime dependencies:** Both `timothyjordan/reporig` and `timothyjordan/reporig-internal` scripts run on Node.js 20+ native ESM with zero third-party runtime packages, using built-in Node APIs and preinstalled CLIs (`git`, `gh`, `linear`).
2. **Protected path rules in `reporig`:** `skills/reporig/scripts/templates/linear-cli.mjs` is a protected path. Updates must stay in sync with `.agents/references/linear-cli.mjs`, `.agents/references/linear-cli-shim.md`, `skills/reporig/scripts/render-references.mjs`, and `tests/linear-cli.test.mjs`, and must contain zero em dashes, zero spaced hyphens, and zero real API key prefixes.
3. **Upgrade propagation in `reporig`:** Other repositories rigged with `providers.issues.includeCliFallback: true` must automatically detect drift in `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md` during `check-upgrades` / `/reporig update` and receive the updated files on `apply`.
4. **Repository boundary:** `timothyjordan/reporig-internal` is private; `timothyjordan/reporig` is public. The weekly automation only commits to `timothyjordan/reporig-internal` and treats `timothyjordan/reporig` as read-only.

## Approaches Considered

### Approach 1: Stateful hybrid in `reporig-internal` + `linear-cli.mjs` fixes in `reporig` (Chosen)
- A deterministic Node.js probe script (`scripts/probe.mjs`) in `reporig-internal` checks every repo in `reporig`'s `catalog.mjs` via `gh` / GitHub API, compares skill paths against the previous week's snapshot, and pulls existing `reporig` Linear issues for deduplication.
- An Antigravity weekly automation runs the probe, executes the four deep-research tracks following `RUNBOOK.md`, applies an explicit signal bar, files the weekly parent + child issues in Linear (when recommendations >= 1), and commits a dated Markdown report (`reports/YYYY-MM-DD.md`) plus an updated `state/ledger.json` back to `reporig-internal`.
- `timothyjordan/reporig` fixes the `linear-cli.mjs` GraphQL complexity bug and adds label support, which `/reporig update` propagates to other repos via existing reference-file drift detection.
- **Trade-offs:** Small upfront investment in `scripts/probe.mjs` and the ledger schema, in exchange for reliable deterministic catalog checks, lower token usage, an audit trail on zero-issue weeks, and strong deduplication against previously evaluated candidates.

### Approach 2: Stateless prompt-only runbook in `reporig-internal` (Rejected)
- Store only `RUNBOOK.md` and an automation prompt in `reporig-internal`, relying solely on Linear queries for memory without committing anything back to git.
- **Trade-offs:** Simpler initial setup and zero git writes during runs, but wastes agent context re-checking all 24 catalog repos manually every week, has no memory of candidates evaluated and skipped (or placed on a watchlist), and leaves no record when a run produces zero issues.

### Approach 3: GitHub Actions cron with external LLM API (Rejected)
- Run a scheduled GitHub Actions workflow calling an external LLM API and Linear API.
- **Trade-offs:** Unattended CI execution, but contradicts the request for an Antigravity automation, requires separate LLM API key management and billing, and loses Antigravity's native research and browsing loop.

## Detailed Design

### Part 1: `timothyjordan/reporig` (`linear-cli.mjs` and `/reporig update` propagation)

#### 1.1 Fix GraphQL complexity limit in `fetchProjects` and `resolveProject`
Currently, `fetchProjects` in `skills/reporig/scripts/templates/linear-cli.mjs` queries:
```graphql
query Projects { projects(first: 250) { nodes { id name state slugId teams(first: 50) { nodes { id key name } } } } }
```
Because Linear computes nested connection complexity multiplicatively (`250 * 50 = 12,500`), this exceeds Linear's 10,000 query complexity limit and breaks `linear projects`, `linear issues --project`, `linear create --project`, and `linear update --project`.

Changes:
- Paginate `fetchProjects` using `projects(first: 50, after: $after)` with `teams(first: 10)` and `pageInfo { hasNextPage endCursor }` (complexity ~500 per page, well below 10,000), looping until `hasNextPage` is false (with a reasonable page cap to prevent infinite loops).
- Keep `resolveProject(ctx, projectRef)` matching case-insensitively by `id`, `slugId`, or `name` across the paginated project list.

#### 1.2 Add issue label support to `linear-cli.mjs`
Add first-class label support so both the weekly automation and other rigged repos can tag and filter issues cleanly:
- **New command `linear labels [--team <KEY>] [--json]`:** Fetches issue labels via `issueLabels` (paginated or `first: 250`, low complexity). When `--team` is supplied, returns labels belonging to that team plus workspace-wide labels (`team == null`).
- **Label resolution helper:** Resolves each label name or UUID case-insensitively against the target team's labels and workspace-wide labels (`team == null`). Fails with a clear error listing available labels if any requested label is not found.
- **Flag support (`--label` and `--add-label`):**
  - Support repeated `--label` flags and comma-separated values (for example `--label triage` or `--label triage,research` or `--label triage --label research`).
  - `linear create`: accept `--label` and pass resolved `labelIds` in `issueCreate` input.
  - `linear update`: accept `--label` (replaces issue labels with resolved `labelIds`) and `--add-label` (merges resolved `labelIds` with the issue's existing label IDs). Reject passing both `--label` and `--add-label` together, or define explicit merge semantics clearly.
  - `linear issues` / `linear list`: accept `--label` to filter issues by label name/id (using Linear's `labels: { some: { id: { in: [...] } } }` filter or `name: { eqIgnoreCase: ... }`).
- **Include labels in read outputs:**
  - Include `labels(first: 20) { nodes { id name } }` in `issues` and `view` GraphQL queries. (Ensure `issues` query complexity stays well below 10,000 even at `--limit 100`: `100 * 20 = 2,000` plus scalar fields is safe, or use `labels(first: 10)` for `1,000`.)
  - Display labels in human-readable `view` output and include `labels` in `--json` output for `issues` and `view`.

#### 1.3 Docs, repo copy, and `/reporig update` propagation
- Update `skills/reporig/scripts/render-references.mjs` (`renderLinearCliShimMd`) to document `linear labels` and `--label` / `--add-label` flags in the command table.
- Sync `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md` in `timothyjordan/reporig` to match the updated template and renderer.
- Verify `/reporig update` propagation: `skills/reporig/scripts/upgrades.mjs` already detects drift on `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md` whenever `providers.issues.includeCliFallback` is `true`, and `cli.mjs apply` overwrites them from the new template. Add/confirm test coverage in `tests/linear-cli.test.mjs`, `tests/render-references.test.mjs`, and `tests/upgrades.test.mjs` so that running `/reporig update` on any repo with an older `linear-cli.mjs` flags drift and installs the updated CLI.

---

### Part 2: `timothyjordan/reporig-internal` (Weekly Research Automation)

#### 2.1 Repository layout
```text
timothyjordan/reporig-internal/
├── README.md                  # Setup guide: Antigravity project resources, weekly schedule, prompt link
├── AGENTS.md                  # Concise operational rules for automated runs in this private repo
├── RUNBOOK.md                 # Full 4-track research playbook, rubric, dedupe rules, Linear templates
├── prompts/
│   └── weekly-research.md     # Copy-pasteable prompt for the Antigravity weekly automation
├── scripts/
│   └── probe.mjs              # Deterministic Node.js 20+ ESM probe for catalog health + Linear dedupe
├── state/
│   └── ledger.json            # Cross-week memory (catalogSnapshot, filed, watched, dismissed)
└── reports/
    └── .gitkeep               # Weekly dated reports: reports/YYYY-MM-DD.md
```

#### 2.2 Deterministic probe (`scripts/probe.mjs`)
Runs at the start of every weekly automation before any web research:
1. **Locate `reporig` checkout:** Accepts `--reporig-dir <path>` (defaulting to sibling `../reporig` or `/home/antigravity/timothyjordan/reporig`). If not present locally, optionally supports `--clone-if-missing` (shallow clone of `https://github.com/timothyjordan/reporig.git` to a temp directory) so the probe still works if only `reporig-internal` is mounted.
2. **Load catalog:** Dynamically imports `CURATED_SPINES` and `CURATED_SKILLS` from `<reporig-dir>/skills/reporig/scripts/catalog.mjs`.
3. **Inspect upstream GitHub repos:** For each unique `owner/repo` in the catalog, queries GitHub via `gh api repos/<owner>/<repo>` (gracefully handling 404/renamed/rate-limit errors) to collect:
   - `exists`, `archived`, `disabled`, `default_branch`, `pushed_at`, `stargazers_count`, `full_name` (catches repo renames/transfers).
   - Default-branch git tree (`gh api repos/<owner>/<repo>/git/trees/<default_branch>?recursive=1`) to discover all `SKILL.md` paths currently in the repo, compare them against the catalog entry's `includePaths`, `excludePaths`, and `skillNames` / `stageSkills`, and flag:
     - broken or missing paths,
     - new upstream `SKILL.md` files not yet included or listed in `catalog.mjs`,
     - removed skills that are still listed in `catalog.mjs`.
4. **Diff against `state/ledger.json`:** Compares the fresh snapshot against `ledger.catalogSnapshot` to surface week-over-week changes (newly archived, newly pushed after long dormancy, new skills added since last run).
5. **Pull Linear deduplication index:** Calls the bootstrapped `linear` CLI (`linear issues --project reporig --limit 100 --json` or a targeted low-complexity GraphQL query if needed to include `Canceled` and `Done` states) to extract `{ identifier, title, state, labels, parent, createdAt, url }` for existing issues in the `reporig` project.
6. **Output:** Writes a structured JSON summary to stdout (or `--out <file>`) containing `runDate`, `catalogHealth`, `catalogDiff`, `linearIssues`, and `ledgerSummary`.

#### 2.3 Weekly research playbook (`RUNBOOK.md`)
Defines the end-to-end procedure the Antigravity automation follows each week:
1. **Bootstrap and sync:** Pull latest `reporig-internal` (and `reporig` if mounted locally), ensure `linear` CLI is bootstrapped from `reporig`'s `.agents/references/linear-cli.mjs` (never print keys), and run `node scripts/probe.mjs`.
2. **Execute all four research tracks:**
   - **Track 1 (Catalog health):** Review probe findings (broken URLs, archived/stale repos, `includePaths` drift, new upstream skills inside existing packs, superseded packs).
   - **Track 2 (New skills and spines):** Search GitHub and the web for notable new portable `SKILL.md` skills and workflow spines across AI coding harnesses. Evaluate every candidate against the inclusion bar:
     - Portable `SKILL.md` structure (or clean markdown subset) with zero opaque binary requirements unless clearly gated.
     - Credible maintainer or real community adoption (not a one-day experiment).
     - Fills a real gap or meaningfully outperforms an existing `catalog.mjs` entry.
     - Zero-trust / supply-chain sanity check (no suspicious install scripts or credential harvesting).
   - **Track 3 (Harness and `AGENTS.md` best practices):** Check official docs, changelogs, and release notes for Antigravity, Claude Code, Codex, Cursor, and Gemini CLI regarding `AGENTS.md` / `CLAUDE.md`, skill discovery, hooks, MCP, and context engineering.
   - **Track 4 (Competitive and adjacent tools):** Check notable adjacent repo-rigging or agent-configuration projects for useful workflows, UX improvements, or pitfalls.
3. **Filter, deduplicate, and size recommendations:**
   - Cross-check every candidate against `linearIssues` (open, done, and canceled) and `state/ledger.json` (`filed`, `dismissed`).
   - Do not re-file anything already open, completed, or canceled in Linear unless a material new fact directly addresses the prior rejection.
   - Apply the signal bar: prefer zero issues over filler. Target right-sized units of work (one focused PR each). Combine closely related tiny items (for example, updating two stale `includePaths` in `catalog.mjs` can be one catalog-maintenance issue if they are small, or separate if each requires distinct evaluation).
   - Classify each surviving recommendation as either **Actionable change** or **Discussion / options**.
4. **Create Linear issues (only if recommendations >= 1):**
   - Create **one parent issue**:
     - Project: `reporig`
     - State: `Todo`
     - Assignee: unassigned (`--assignee none`)
     - Label: `triage` only
     - Title: `Weekly reporig research (YYYY-MM-DD)`
     - Description: Executive summary of the run, count of recommendations by track, list of child issues (updated after children are created, or linked via parent/child relation), and a brief note on tracks that had no actionable findings.
   - Create **one child issue per recommendation** with `--parent <PARENT-ID>`, project `reporig`, state `Todo`, assignee unassigned (`--assignee none`), label `triage` only:
     - **Actionable change template:** Summary, Track, Evidence & links, Proposed change in `reporig` (files/modules affected), Acceptance criteria.
     - **Discussion / options template:** Summary, Track, Context & evidence, Options (2 to 3 concrete options with trade-offs), Tentative recommendation, Decision needed.
   - If there are **0 recommendations**, create **no Linear issues**.
5. **Update state and commit report to `reporig-internal`:**
   - Write `reports/YYYY-MM-DD.md` summarizing probe results, what was researched across all four tracks, recommendations filed (with Linear issue IDs and URLs), candidates added to `watched`, and candidates `dismissed` (with reason).
   - Update `state/ledger.json` (`lastRunAt`, `catalogSnapshot`, `filed`, `watched`, `dismissed`).
   - Commit and push directly to `main` of `timothyjordan/reporig-internal` (never touch `timothyjordan/reporig`).

#### 2.4 Antigravity automation setup (`prompts/weekly-research.md` & `README.md`)
- `README.md` documents the one-time setup in Antigravity:
  - Attach `timothyjordan/reporig-internal` (primary), `timothyjordan/reporig` (read-only reference), and `linear-key.txt` to the automation's project.
  - Note the prerequisite that the `triage` label exists on the target Linear team (`TJ` already has it).
  - Configure a weekly schedule (e.g., Monday mornings).
  - Paste the short trigger prompt from `prompts/weekly-research.md` (which instructs the agent to read `AGENTS.md` and `RUNBOOK.md` and execute the weekly run end-to-end).

## Decisions Made and What Is Left to the Builder

### Decisions locked in by user
- Strictly internal to maintaining `reporig`, hosted in private repo `timothyjordan/reporig-internal`.
- Approach 1 (stateful hybrid: deterministic Node probe + deep-research playbook + git-committed ledger/reports).
- All four research tracks in scope.
- Weekly parent issue only when there is at least one recommendation, with one child issue per recommendation, in project `reporig`, state `Todo`, unassigned (`--assignee none`), and labeled `triage` only on both parent and children.
- Weekly runs commit and push `reports/YYYY-MM-DD.md` and `state/ledger.json` directly to `main` of `timothyjordan/reporig-internal`.
- `linear-cli.mjs` improvements live in `timothyjordan/reporig` and are picked up by `/reporig update` on other rigged repos.

### Calls made by the author (flagged for review)
- **No automatic label creation in `linear-cli.mjs`:** Keep `linear-cli.mjs` read-only on label definitions (fail with a clear error listing available labels if a requested label does not exist). Team `TJ` already has the `triage` label, and `README.md` documents it as a prerequisite.
- **Two-repo implementation sequencing:** Implement and test Part 1 (`linear-cli.mjs` + `/reporig update` drift tests) in `timothyjordan/reporig` on the `TJ-1969` feature branch first, then bootstrap `timothyjordan/reporig-internal` (including seeding `state/ledger.json` with an initial catalog snapshot using the updated `linear-cli.mjs` and local `reporig` checkout).

### Left to the builder
- Exact pagination page size and GraphQL variable naming in `linear-cli.mjs` (as long as complexity stays well below 10,000).
- Exact JSON property names in `scripts/probe.mjs` output and `state/ledger.json` (provided `catalogSnapshot`, `filed`, `watched`, and `dismissed` are clearly represented).
- Exact Markdown formatting of `RUNBOOK.md`, `prompts/weekly-research.md`, and `reports/YYYY-MM-DD.md`.
- Unit tests for `scripts/probe.mjs` (using Node's built-in `node --test` runner) covering catalog diffing and path-drift detection.
