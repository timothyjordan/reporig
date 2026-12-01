# Weekly Research Automation and Linear CLI Enhancements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix Linear CLI GraphQL complexity and add label support in `timothyjordan/reporig` (propagated via `/reporig update`), and build the stateful weekly research automation in the private `timothyjordan/reporig-internal` repository.

**Architecture:** Part 1 updates `skills/reporig/scripts/templates/linear-cli.mjs` and `skills/reporig/scripts/render-references.mjs` in `timothyjordan/reporig`, syncing `.agents/references/` and verifying drift detection in `check-upgrades` so `/reporig update` propagates the updated CLI to other rigged repos. Part 2 populates `timothyjordan/reporig-internal` with a zero-dependency Node.js probe (`scripts/probe.mjs`), unit tests (`tests/probe.test.mjs`), the 4-track `RUNBOOK.md`, `AGENTS.md`, `prompts/weekly-research.md`, `README.md`, and an initially seeded `state/ledger.json`.

**Tech Stack:** Node.js 20+ native ESM (zero external runtime dependencies), `node:test`, `git`, `gh` CLI, Linear GraphQL API.

**Spec:** `docs/superpowers/specs/2026-12-01-weekly-research-automation-design.md`

## Global Constraints

- Zero external npm runtime dependencies in both `timothyjordan/reporig` and `timothyjordan/reporig-internal`.
- Zero em dashes, zero spaced hyphens as punctuation, and zero real API key prefixes in `linear-cli.mjs`, tests, and docs.
- Never print, log, or commit Linear API keys or secrets.
- `timothyjordan/reporig` is public and read-only for the weekly automation; `timothyjordan/reporig-internal` is private.
- Weekly Linear issues use project `reporig`, state `Todo`, assignee `none` (`--assignee none`), label `triage` only on both parent and child issues, and zero issues when there are zero recommendations.
- Run `npm test` in `timothyjordan/reporig` (and `node --test` in `timothyjordan/reporig-internal`) before every commit.

## Review Focus

- Repeated `--label` flags and comma-separated values with whitespace or duplicates (`--label "triage, research" --label triage`) resolve to deduplicated `labelIds`, and passing both `--label` and `--add-label` on `update` fails fast with a clear error.
- Workspaces with more than 50 projects paginate cleanly through `pageInfo.hasNextPage` and `endCursor` while keeping per-request GraphQL complexity well below 10,000.
- `linear issues` with `labels(first: 10)` stays well below Linear's 10,000 complexity limit even at `--limit 100`, and `--label` filters case-insensitively across team and workspace-wide labels.
- `scripts/probe.mjs` handles 404, archived, renamed, or rate-limited upstream GitHub repos per-entry without crashing the overall probe run.
- `scripts/probe.mjs` handles an empty/missing `state/ledger.json` (first run baseline) and missing local `reporig` checkout cleanly.

---

## File Map

### Part 1: `timothyjordan/reporig` (branch `timothy/tj-1969-weekly-or-daily-updates-to-check`)
- Modify: `skills/reporig/scripts/templates/linear-cli.mjs` (paginated `fetchProjects`, `labels` command, `--label`/`--add-label` flags, `labels` in `issues`/`view`)
- Modify: `skills/reporig/scripts/render-references.mjs` (document `labels` command and `--label`/`--add-label` flags in `renderLinearCliShimMd`)
- Sync: `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md`
- Modify: `tests/linear-cli.test.mjs`, `tests/render-references.test.mjs`, `tests/upgrades.test.mjs`

### Part 2: `timothyjordan/reporig-internal` (branch `main`)
- Create: `scripts/probe.mjs` (catalog health probe, upstream `SKILL.md` path-drift check, ledger diff, Linear dedupe index)
- Create: `tests/probe.test.mjs` (unit tests for catalog diffing, path-drift detection, error resilience, and empty ledger baseline)
- Create: `AGENTS.md`, `RUNBOOK.md`, `prompts/weekly-research.md`, `README.md`, `reports/.gitkeep`, `state/ledger.json`

---

### Task 1: Fix `fetchProjects` GraphQL complexity limit with cursor pagination

**Files:**
- Modify: `skills/reporig/scripts/templates/linear-cli.mjs:277-285`
- Test: `tests/linear-cli.test.mjs`

**Interfaces:**
- Produces: `fetchProjects(ctx)` returning `Promise<Array<{ id, name, state, slugId, teams: { nodes: Array<{ id, key, name }> } }>>` using paginated queries (`projects(first: 50, after: $after)` with `teams(first: 10)` and `pageInfo { hasNextPage endCursor }`, capped at 20 pages).

- [ ] **Step 1: Write failing test in `tests/linear-cli.test.mjs`**

Update the mock GraphQL server in `tests/linear-cli.test.mjs` so that:
1. Any `projects` query whose `projects(first: N)` * `teams(first: M)` exceeds 10,000 returns `{ errors: [{ message: 'Query too complex' }] }`.
2. `projects(first: $first, after: $after)` slices `projects` by cursor and returns `pageInfo: { hasNextPage, endCursor }`.

Add a test `projects and resolveProject paginate under Linear complexity limit in many-teams mode`:
- Runs `linear projects --json` against `mode: 'many-teams'` (55 projects across 2 pages of 50).
- Asserts exit code 0, all 55 projects returned, and at least 2 `Projects` GraphQL requests recorded.
- Runs `linear issues --project "Project 55" --json` and asserts exit code 0 with `proj-55` resolved.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/linear-cli.test.mjs`
Expected: FAIL with `Linear GraphQL error: Query too complex` (from the old `projects(first: 250)` * `teams(first: 50)` query).

- [ ] **Step 3: Implement paginated `fetchProjects(ctx)` in `skills/reporig/scripts/templates/linear-cli.mjs`**

Replace `fetchProjects(ctx)` (lines 277-284) to loop with `first: 50`, `after: cursor`, `teams(first: 10)`, and `pageInfo { hasNextPage endCursor }` up to `MAX_PAGES = 20`, accumulating `nodes` until `!pageInfo?.hasNextPage || !pageInfo?.endCursor`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/linear-cli.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/templates/linear-cli.mjs tests/linear-cli.test.mjs
git commit -m "fix(linear-cli): paginate projects query to stay under Linear complexity limit"
```

---

### Task 2: Add issue label listing, filtering, and assignment to `linear-cli.mjs`

**Files:**
- Modify: `skills/reporig/scripts/templates/linear-cli.mjs:10-105,270-360,560-940`
- Test: `tests/linear-cli.test.mjs`

**Interfaces:**
- Produces:
  - CLI command `linear labels [--team <KEY>] [--json]`
  - Multi-value flags `--label <name-or-id>` (repeatable and comma-separated) on `create`, `update`, `issues`/`list`, and `--add-label <name-or-id>` on `update`
  - Helpers `parseMultiValueFlag(rawValues)`, `fetchLabels(ctx, teamId)`, `resolveLabelIds(ctx, teamId, rawValues)`
  - `labels(first: 10) { nodes { id name } }` included in `issues` and `view` queries and printed in `view` human-readable output (`Labels: triage, research` or `Labels: none`).

- [ ] **Step 1: Write failing tests in `tests/linear-cli.test.mjs`**

Extend the mock server in `tests/linear-cli.test.mjs` with `issueLabels` (team-scoped labels `triage` on `team-tj`, `research` on `team-tj`, `flight` on `team-sw`, plus workspace-wide `Bug` with `team: null`), label filtering on `issues`, and `labels: { nodes: [...] }` on `sampleIssue`, `issueCreate`, and `issueUpdate` responses.

Add tests covering:
1. `linear labels --team TJ --json` returns `TJ` labels plus workspace-wide `Bug`, excluding `SW` labels.
2. `linear create --title "Weekly test" --project "Space Wars" --team TJ --assignee none --label "triage, Bug" --label triage --json` sends deduplicated `labelIds: ['label-tj-triage', 'label-ws-bug']` and omits `assigneeId`.
3. `linear update TJ-42 --add-label triage --json` merges `label-tj-triage` with `sampleIssue`'s existing labels; `linear update TJ-42 --label Bug --json` replaces `labelIds` with `['label-ws-bug']`; passing both `--label` and `--add-label` fails with exit code 1 and a clear error message.
4. `linear issues --project "Space Wars" --label triage --json` passes a label filter and returns `labels` in each issue node; `linear view TJ-42` prints `Labels: ...` and `--json` includes `labels`.
5. Requesting an unknown label (`--label nonexistent`) fails with exit code 1 and lists available labels.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/linear-cli.test.mjs`
Expected: FAIL with unknown flag `--label` / unknown command `labels`.

- [ ] **Step 3: Implement label support in `skills/reporig/scripts/templates/linear-cli.mjs`**

- Update `parseCliArgs` to accumulate `MULTI_VALUE_FLAGS = new Set(['label', 'add-label'])` as string arrays (supporting both repeated flags and inline `--label=a,b`).
- Add `parseLabelArgs(rawValues)` splitting on commas, trimming, dropping empty entries, and deduplicating case-insensitively while preserving order.
- Add `fetchLabels(ctx, teamId = null)` querying `issueLabels(first: 250)` (with `team { id key name }`) and filtering client-side to `label.team == null || label.team.id === teamId` when `teamId` is provided.
- Add `resolveLabelIds(ctx, teamId, rawValues)` matching each token case-insensitively by `id` or `name` against team + workspace labels and throwing a clear error listing available label names if any token is unmatched.
- Update `resolveIssueWithTeam(ctx, issueRef)` to also select `labels(first: 20) { nodes { id name } }` so `--add-label` can merge existing label IDs.
- Add `labels` command, `--label` on `issues`/`list` and `create`, `--label` / `--add-label` (mutually exclusive) on `update`, and `labels(first: 10) { nodes { id name } }` in `issues`, `view`, `create`, and `update` responses.
- Update `printUsage()` with `labels` and `--label` / `--add-label` notes. Ensure zero em dashes or spaced hyphens.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/linear-cli.test.mjs`
Expected: PASS (including the writing-style / no-em-dash test).

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/templates/linear-cli.mjs tests/linear-cli.test.mjs
git commit -m "feat(linear-cli): add labels command and --label/--add-label support"
```

---

### Task 3: Update reference docs, repo copy, and verify `/reporig update` drift propagation

**Files:**
- Modify: `skills/reporig/scripts/render-references.mjs:144-164`
- Sync: `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md`
- Test: `tests/render-references.test.mjs`, `tests/upgrades.test.mjs`

**Interfaces:**
- Consumes: updated `skills/reporig/scripts/templates/linear-cli.mjs` from Tasks 1-2.
- Produces: updated `renderLinearCliShimMd` table and verified drift detection in `check-upgrades` / `apply`.

- [ ] **Step 1: Write failing tests in `tests/render-references.test.mjs` and `tests/upgrades.test.mjs`**

- In `tests/render-references.test.mjs`: assert rendered `linear-cli-shim.md` documents `linear labels` and `--label`.
- In `tests/upgrades.test.mjs`: confirm/extend the reference-drift test so an older `.agents/references/linear-cli.mjs` (missing `labels` support) triggers a drift upgrade item in `evaluateUpgrades` / `check-upgrades`, and running `apply` replaces it verbatim with the new template.

- [ ] **Step 2: Run tests to verify failure**

Run: `node --test tests/render-references.test.mjs tests/upgrades.test.mjs`
Expected: FAIL on missing `linear labels` / `--label` in rendered `linear-cli-shim.md`.

- [ ] **Step 3: Update `skills/reporig/scripts/render-references.mjs` and sync `.agents/references/`**

- Add `linear labels [--team <KEY>] [--json]` and mention `--label` / `--add-label` in the `issues`, `create`, and `update` rows of `renderLinearCliShimMd`.
- Copy `skills/reporig/scripts/templates/linear-cli.mjs` to `.agents/references/linear-cli.mjs` (preserving `+x`) and regenerate `.agents/references/linear-cli-shim.md` (via `syncReferences` or matching exact output).

- [ ] **Step 4: Run full `reporig` test suite**

Run: `npm test`
Expected: PASS (all test files in `tests/*.test.mjs` green).

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/render-references.mjs .agents/references/linear-cli.mjs .agents/references/linear-cli-shim.md tests/render-references.test.mjs tests/upgrades.test.mjs
git commit -m "docs(linear-cli): update shim docs and sync repo reference copy"
```

---

### Task 4: Build deterministic catalog and Linear probe in `timothyjordan/reporig-internal`

**Files:**
- Clone: `timothyjordan/reporig-internal` into `/home/antigravity/timothyjordan/reporig-internal`
- Create: `/home/antigravity/timothyjordan/reporig-internal/scripts/probe.mjs`
- Create: `/home/antigravity/timothyjordan/reporig-internal/tests/probe.test.mjs`

**Interfaces:**
- Consumes: `<reporig-dir>/skills/reporig/scripts/catalog.mjs` (`CURATED_SPINES`, `CURATED_SKILLS`), `gh` CLI, and bootstrapped `linear` CLI (with Task 1-2 fixes).
- Produces:
  - Exported pure functions from `scripts/probe.mjs` for unit testing:
    - `parseGitHubOwnerRepo(url)` -> `{ owner, repo } | null`
    - `discoverSkillPathsFromTree(treeEntries)` -> `string[]` (paths ending in `SKILL.md`)
    - `evaluateCatalogEntryDrift(entry, discoveredSkillPaths)` -> `{ missingPaths, newSkillPaths, matchedPaths }`
    - `diffCatalogSnapshots(previousSnapshot, currentSnapshot)` -> `{ newlyArchived, newlyBroken, renamed, newSkillsDetected, removedSkillsDetected }`
  - CLI entrypoint `node scripts/probe.mjs [--reporig-dir <path>] [--ledger <path>] [--out <path>] [--clone-if-missing] [--skip-linear]` emitting JSON `{ runDate, reporigDir, catalogHealth, catalogDiff, linearIssues, ledgerSummary }`.

- [ ] **Step 1: Clone `timothyjordan/reporig-internal` and write failing unit tests in `tests/probe.test.mjs`**

Clone `https://github.com/timothyjordan/reporig-internal.git` to `/home/antigravity/timothyjordan/reporig-internal`.
Write `tests/probe.test.mjs` using `node:test` and `node:assert/strict` testing:
1. `parseGitHubOwnerRepo` handles `.git` suffix and plain HTTPS URLs.
2. `evaluateCatalogEntryDrift` detects broken `includePaths`, newly added upstream `SKILL.md` files outside current `skillNames`/`stageSkills`, and respects `excludePaths`.
3. `diffCatalogSnapshots` handles an empty/null previous snapshot (first run baseline with zero false-positive diffs) and detects newly archived repos, newly broken (404) repos, renamed `full_name`, and newly added upstream skills.
4. Per-repo probe errors (simulated 404 or rate limit) record `{ ok: false, error }` for that repo without throwing or aborting the remaining repos.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/probe.test.mjs` (in `/home/antigravity/timothyjordan/reporig-internal`)
Expected: FAIL with module not found `../scripts/probe.mjs`.

- [ ] **Step 3: Implement `scripts/probe.mjs`**

Implement zero-dependency Node.js 20+ ESM module exporting the pure functions above and running the CLI when invoked directly (`import.meta.url === pathToFileURL(process.argv[1]).href`).
- Locate `reporig` via `--reporig-dir`, sibling `../reporig`, or `/home/antigravity/timothyjordan/reporig`; if missing and `--clone-if-missing` is set, shallow-clone `https://github.com/timothyjordan/reporig.git` into a temp directory and clean up on exit.
- Query each unique `owner/repo` via `gh api repos/<owner>/<repo>` and `gh api repos/<owner>/<repo>/git/trees/<default_branch>?recursive=1` with `execFileSync`, catching errors per-repo so a single 404/rate-limit never crashes the probe.
- Pull Linear dedupe index via `linear issues --project reporig --limit 100 --json` (using `$APP_DATA_DIR/bin/linear` or `linear` on `PATH`), returning `{ ok, issues, error }` gracefully if skipped or unavailable.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/probe.test.mjs` (in `/home/antigravity/timothyjordan/reporig-internal`)
Expected: PASS.

- [ ] **Step 5: Commit in `timothyjordan/reporig-internal`**

```bash
git add scripts/probe.mjs tests/probe.test.mjs
git commit -m "feat: add deterministic catalog and Linear deduplication probe"
```

---

### Task 5: Write operational playbook, automation prompt, AGENTS.md, and README in `timothyjordan/reporig-internal`

**Files:**
- Create: `/home/antigravity/timothyjordan/reporig-internal/AGENTS.md`
- Create: `/home/antigravity/timothyjordan/reporig-internal/RUNBOOK.md`
- Create: `/home/antigravity/timothyjordan/reporig-internal/prompts/weekly-research.md`
- Create: `/home/antigravity/timothyjordan/reporig-internal/README.md`
- Create: `/home/antigravity/timothyjordan/reporig-internal/reports/.gitkeep`

**Interfaces:**
- Consumes: `scripts/probe.mjs` CLI interface from Task 4 and `linear` CLI flags (`--project reporig --state Todo --assignee none --label triage --parent <ID>`) from Tasks 1-2.
- Produces: complete maintainer documentation and Antigravity automation prompt.

- [ ] **Step 1: Write `AGENTS.md`, `RUNBOOK.md`, `prompts/weekly-research.md`, `README.md`, and `reports/.gitkeep`**

- `AGENTS.md`: concise rules for automated runs in `reporig-internal` (never edit or push to `timothyjordan/reporig`, commit weekly reports and `state/ledger.json` directly to `main` of `reporig-internal`, never print or commit Linear API keys, plain English with no em dashes or spaced hyphens).
- `RUNBOOK.md`: full step-by-step weekly procedure covering:
  1. Bootstrap and sync (pull repos, bootstrap `linear` CLI from `reporig/.agents/references/linear-cli.mjs`, run `node scripts/probe.mjs`).
  2. All 4 research tracks (Catalog health, New skills and spines with explicit quality/security bar, Harness and `AGENTS.md` best practices, Competitive and adjacent tools).
  3. Deduplication against Linear (`Todo`, `In Progress`, `In Review`, `Done`, `Canceled`) and `state/ledger.json` (`filed`, `dismissed`), plus right-sizing rubric.
  4. Linear issue creation rules (0 recommendations = 0 issues; >= 1 recommendations = 1 parent issue `Weekly reporig research (YYYY-MM-DD)` + 1 child issue per recommendation, all `--project reporig --state Todo --assignee none --label triage`, with Actionable Change and Discussion/Options templates).
  5. Writing `reports/YYYY-MM-DD.md`, updating `state/ledger.json`, and committing/pushing directly to `main` of `reporig-internal`.
- `prompts/weekly-research.md`: short, copy-pasteable trigger prompt for the Antigravity weekly scheduled automation.
- `README.md`: one-time setup instructions (attach `timothyjordan/reporig-internal`, `timothyjordan/reporig`, and `linear-key.txt`; confirm `triage` label exists on team `TJ`; configure weekly schedule; paste prompt from `prompts/weekly-research.md`).

- [ ] **Step 2: Verify writing style and file completeness**

Run a quick check in `/home/antigravity/timothyjordan/reporig-internal` confirming all files exist and contain zero em dashes (`—`) and zero real API key prefixes (`lin_api_`).

- [ ] **Step 3: Commit in `timothyjordan/reporig-internal`**

```bash
git add AGENTS.md RUNBOOK.md prompts/weekly-research.md README.md reports/.gitkeep
git commit -m "docs: add weekly research runbook, prompt, and setup guide"
```

---

### Task 6: Seed initial `state/ledger.json` and run end-to-end verification

**Files:**
- Create: `/home/antigravity/timothyjordan/reporig-internal/state/ledger.json`

**Interfaces:**
- Consumes: updated `linear-cli.mjs` from Tasks 1-2 (bootstrapped to `$APP_DATA_DIR/bin/linear`) and `scripts/probe.mjs` from Task 4.
- Produces: baseline `state/ledger.json` populated from a real live probe run against `timothyjordan/reporig` and Linear `reporig` project.

- [ ] **Step 1: Bootstrap updated `linear-cli.mjs` and run `scripts/probe.mjs` live**

Copy `/home/antigravity/timothyjordan/reporig/skills/reporig/scripts/templates/linear-cli.mjs` to `"$APP_DATA_DIR/bin/linear"` and run:
- `linear projects` (verify no `Query too complex` error)
- `linear labels --team TJ` (verify `triage` appears)
- `linear issues --project reporig --limit 20` (verify succeeds and returns issues)
- `node scripts/probe.mjs --reporig-dir /home/antigravity/timothyjordan/reporig --init-ledger` (or write initial `state/ledger.json` from the live probe's `catalogHealth` snapshot, with empty `filed: []`, `watched: []`, `dismissed: []`).

- [ ] **Step 2: Verify all tests pass in both repos**

- Run `npm test` in `/home/antigravity/timothyjordan/reporig` -> all tests pass.
- Run `node --test` in `/home/antigravity/timothyjordan/reporig-internal` -> all tests pass.

- [ ] **Step 3: Commit and push `timothyjordan/reporig-internal` to `main`, and push `timothyjordan/reporig` feature branch**

- In `/home/antigravity/timothyjordan/reporig-internal`: commit `state/ledger.json` and push to `origin main`.
- In `/home/antigravity/timothyjordan/reporig`: push `timothy/tj-1969-weekly-or-daily-updates-to-check` to `origin`, then present local verification steps to the user before opening a PR.
