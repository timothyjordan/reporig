# Harden `linear-cli.mjs` Template and Shim Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden `skills/reporig/scripts/templates/linear-cli.mjs` and `linear-cli-shim.md` so multi-team projects require `--team`, generic `LINEAR_API_*` env vars cannot hijack the CLI, and `auth-key` / bootstrap docs avoid exposing keys in chat or argv.

**Architecture:** All runtime changes live in the zero-dependency ESM template `skills/reporig/scripts/templates/linear-cli.mjs`, while bootstrap documentation lives in `renderLinearCliShimMd` inside `skills/reporig/scripts/render-references.mjs`. After both are updated and tested with Node's built-in test runner, the repository's own `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md` are re-synced so self-dogfooding checks stay byte-for-byte consistent.

**Tech Stack:** Node.js 20+ native ESM (`node:fs`, `node:os`, `node:path`, `node:process`, `node:test`, `node:assert/strict`), zero external runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-01-linear-cli-hardening-design.md`

## Global Constraints

- Zero external npm runtime dependencies (Node.js 20+ built-ins only).
- Plain, direct English with zero em dashes (`—`) and zero spaced hyphens (` - `) in code, comments, docs, and tests.
- Never hardcode, print, or echo Linear API keys or real API key prefixes in code or test output.
- Preserve existing `<APP_DATA_DIR>/linear-token` (`0600`) and mounted `linear-key.txt`/`.linear-key` auto-discovery workflows.
- Keep `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md` byte-for-byte in sync with the template and `render-references.mjs`.

## Review Focus

1. Multi-team project with explicit `--team <KEY>` passed alongside `--project <name>` must succeed and use the explicitly specified team rather than failing with ambiguity.
2. When `LINEAR_API_URL` is set in the environment (for example from app `.dev.vars`) and `LINEAR_CLI_API_URL` is unset, the CLI must ignore `LINEAR_API_URL` and use `https://api.linear.app/graphql` (or fail connecting to it when unmocked rather than hitting the `LINEAR_API_URL` mock).
3. When both a dummy `LINEAR_API_KEY` and a saved `<APP_DATA_DIR>/linear-token` or mounted `linear-key.txt` exist, the saved token / mounted key file must win over `LINEAR_API_KEY`; when no higher-precedence source exists, `LINEAR_API_KEY` and `LINEAR_API_KEY_FILE` must still work as lowest-precedence fallbacks.
4. `linear auth-key -` combined with `--stdin` or `--from-file` must be rejected as conflicting input sources, and empty stdin on `linear auth-key -` must fail cleanly without writing a token file.
5. Non-TTY invocation of `linear auth-key` with no arguments must fail immediately with the usage message rather than hanging waiting for stdin.

---

### Task 1: Disambiguate multi-team projects in `linear create`

**Files:**
- Modify: `skills/reporig/scripts/templates/linear-cli.mjs:722-742`
- Test: `tests/linear-cli.test.mjs`

**Interfaces:**
- Consumes: `resolvedProject.teams?.nodes` returned by `resolveProject(ctx, flags.project)`.
- Produces: Deterministic error `Project "<name>" belongs to multiple teams (<KEYS>); pass --team <KEY>.` when `resolvedProject` has `> 1` teams and `--team` is omitted; single-team auto-inference and explicit `--team` override continue to work.

- [ ] **Step 1: Add a multi-team project fixture and failing tests in `tests/linear-cli.test.mjs`**

Add a multi-team project (`id: 'proj-shared'`, `name: 'Shared Platform'`, `slugId: 'shared-platform'`, `teams.nodes: [team-tj, team-sw]`) to `defaultProjects` in `MOCK_SERVER_WORKER_CODE` inside `tests/linear-cli.test.mjs`, and add a test:

```js
test('create rejects multi-team project when --team is omitted and succeeds when --team is provided', async (t) => {
  // 1. linear create --title "Shared task" --project "Shared Platform" (no --team)
  //    -> status !== 0, stderr matches /Project "Shared Platform" belongs to multiple teams \(TJ, SW\); pass --team <KEY>\./
  //    -> zero issueCreate mutations sent to mock server
  // 2. linear create --title "Shared task" --project "Shared Platform" --team TJ --json
  //    -> status === 0, mutation input has teamId: 'team-tj', projectId: 'proj-shared', stateId: 'state-tj-todo'
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/linear-cli.test.mjs`
Expected: FAIL on the new multi-team test (currently returns `status: 0` and silently picks `team-tj`).

- [ ] **Step 3: Update `create` team resolution in `skills/reporig/scripts/templates/linear-cli.mjs`**

In the `else if (resolvedProject)` branch of `create` (lines 726-733):
- Read `const projectTeams = resolvedProject.teams?.nodes ?? [];`.
- If `projectTeams.length === 0`, throw `Project "${resolvedProject.name}" has no associated team; pass --team <KEY>.`.
- If `projectTeams.length > 1`, format `const teamKeys = projectTeams.map((t) => t.key || t.name || t.id).join(', ');` and throw `Project "${resolvedProject.name}" belongs to multiple teams (${teamKeys}); pass --team <KEY>.`.
- Otherwise assign `teamId = projectTeams[0].id`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/linear-cli.test.mjs`
Expected: PASS (all tests in `tests/linear-cli.test.mjs`).

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/templates/linear-cli.mjs tests/linear-cli.test.mjs
git commit -m "fix(linear-cli): require --team for multi-team projects in create (TJ-2019)"
```

---

### Task 2: Namespace env vars (`LINEAR_CLI_API_URL`, `LINEAR_CLI_API_KEY`, `LINEAR_CLI_API_KEY_FILE`) with Option B fallback

**Files:**
- Modify: `skills/reporig/scripts/templates/linear-cli.mjs:25-53,104-209`
- Test: `tests/linear-cli.test.mjs`

**Interfaces:**
- Consumes: `process.env.LINEAR_CLI_API_URL`, `process.env.LINEAR_CLI_API_KEY`, `process.env.LINEAR_CLI_API_KEY_FILE`, `process.env.LINEAR_API_KEY`, `process.env.LINEAR_API_KEY_FILE`.
- Produces:
  - `resolveEnvPaths()` reads only `LINEAR_CLI_API_URL` (defaulting to `https://api.linear.app/graphql`) and ignores `LINEAR_API_URL`.
  - `resolveApiKey(tokenPath)` resolves in exact order:
    1. `LINEAR_CLI_API_KEY`
    2. `LINEAR_CLI_API_KEY_FILE` (explicit error if unreadable or empty)
    3. `<APP_DATA_DIR>/linear-token`
    4. Mounted/staged key files (`~/upload/linear-key.txt`, `~/upload/.linear-key`, `~/linear-key.txt`, `~/.linear-key`, `./linear-key.txt`, `./.linear-key`, untracked only in cwd)
    5. `LINEAR_API_KEY` (legacy fallback)
    6. `LINEAR_API_KEY_FILE` (legacy fallback; explicit error if unreadable or empty)

- [ ] **Step 1: Update `runLinearCli` helper and write failing env-var precedence and URL-isolation tests in `tests/linear-cli.test.mjs`**

Update `runLinearCli` in `tests/linear-cli.test.mjs` to pass `LINEAR_CLI_API_URL: apiUrl`, support optional `cliApiKey`, `cliApiKeyFile`, `legacyApiUrl`, `apiKey`, `apiKeyFile` parameters, and explicitly clear `LINEAR_API_URL`, `LINEAR_CLI_API_KEY`, `LINEAR_CLI_API_KEY_FILE`, `LINEAR_API_KEY`, and `LINEAR_API_KEY_FILE` when omitted.

Update the precedence test and add a URL-isolation test asserting:
1. `LINEAR_CLI_API_KEY` wins over `LINEAR_CLI_API_KEY_FILE`, `linear-token`, mounted files, `LINEAR_API_KEY`, and `LINEAR_API_KEY_FILE`.
2. `LINEAR_CLI_API_KEY_FILE` wins over `linear-token`, mounted files, and legacy env vars (and errors clearly if unreadable or empty).
3. `<APP_DATA_DIR>/linear-token` and mounted `linear-key.txt`/`.linear-key` files win over legacy `LINEAR_API_KEY` and `LINEAR_API_KEY_FILE` (simulating a repo `.dev.vars` dummy `LINEAR_API_KEY`).
4. When no `LINEAR_CLI_*` env var, saved token, or mounted key file exists, `LINEAR_API_KEY` wins over `LINEAR_API_KEY_FILE`, and `LINEAR_API_KEY_FILE` works as the final fallback (and errors clearly if unreadable or empty).
5. When `LINEAR_API_URL` points at a local mock server and `LINEAR_CLI_API_URL` points at a different local mock server (or is unset with a dead/different port check via `LINEAR_CLI_API_URL`), `LINEAR_API_URL` is ignored and requests go only to `LINEAR_CLI_API_URL`.
6. Missing-key error and `--help` document `LINEAR_CLI_API_KEY`, `LINEAR_CLI_API_KEY_FILE`, and `LINEAR_CLI_API_URL`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/linear-cli.test.mjs`
Expected: FAIL because `linear-cli.mjs` still reads `LINEAR_API_URL` and gives `LINEAR_API_KEY` highest precedence.

- [ ] **Step 3: Implement namespaced env var resolution in `skills/reporig/scripts/templates/linear-cli.mjs`**

- In `resolveEnvPaths()`, read `process.env.LINEAR_CLI_API_URL || DEFAULT_API_URL` (do not read `process.env.LINEAR_API_URL`).
- Add a small helper `readExplicitKeyFile(envVarName, filePath)` to avoid duplicating the read/empty error handling between `LINEAR_CLI_API_KEY_FILE` and `LINEAR_API_KEY_FILE`.
- Update `resolveApiKey(tokenPath)` to follow the 6-step Option B precedence order above.
- Update `printUsage()` and the missing-key error message to document `LINEAR_CLI_API_KEY`, `LINEAR_CLI_API_KEY_FILE`, `LINEAR_CLI_API_URL`, and note `LINEAR_API_KEY`/`LINEAR_API_KEY_FILE` as lowest-precedence fallback.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/linear-cli.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/templates/linear-cli.mjs tests/linear-cli.test.mjs
git commit -m "feat(linear-cli): namespace LINEAR_CLI_* env vars and ignore LINEAR_API_URL (TJ-2019)"
```

---

### Task 3: Add `auth-key -` stdin shorthand and no-echo TTY prompt

**Files:**
- Modify: `skills/reporig/scripts/templates/linear-cli.mjs:25-53,458-520`
- Test: `tests/linear-cli.test.mjs`

**Interfaces:**
- Consumes: `flags['from-file']`, `flags.stdin`, `positionals[1]`, `process.stdin.isTTY`.
- Produces:
  - `linear auth-key -` reads the key from stdin (identical to `linear auth-key --stdin`), rejecting `-` combined with `--stdin` or `--from-file` and rejecting empty stdin.
  - `linear auth-key` with no arguments prompts on stderr with no echo when `process.stdin.isTTY` is true, or throws the usage error when `process.stdin.isTTY` is false.
  - `printUsage()` lists `--from-file`, `--stdin` / `-`, and interactive `auth-key` ahead of the legacy positional `<YOUR_LINEAR_API_KEY>` fallback.

- [ ] **Step 1: Write failing tests for `auth-key -` and non-TTY no-args behavior in `tests/linear-cli.test.mjs`**

Add assertions to `tests/linear-cli.test.mjs`:
1. `linear auth-key -` with piped stdin (`input: '  lin_test_dash_stdin_secret\n'`) succeeds, writes `0600` token without echoing the key, and authenticates the viewer.
2. `linear auth-key - --stdin` and `linear auth-key - --from-file <path>` fail with usage error.
3. `linear auth-key -` with whitespace-only stdin fails with `No Linear API key received on stdin.`.
4. `linear auth-key` with no arguments and non-TTY stdin fails immediately with usage error.
5. `--help` lists `auth-key --from-file <path>`, `auth-key --stdin`, `auth-key -`, and interactive `auth-key` ahead of legacy positional `auth-key <YOUR_LINEAR_API_KEY>`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/linear-cli.test.mjs`
Expected: FAIL because `auth-key -` currently treats `-` as a literal positional key.

- [ ] **Step 3: Implement `auth-key -` and `promptSecretFromTty()` in `skills/reporig/scripts/templates/linear-cli.mjs`**

- Add `async function promptSecretFromTty(promptText)` using `process.stdin.setRawMode(true)` (restoring raw mode in `finally`), writing `promptText` to `process.stderr`, accumulating UTF-8 characters silently, handling `\r`/`\n` (submit), `\u0003` (Ctrl+C -> reject with `'Aborted.'`), and `\u007f`/`\b` (backspace).
- In the `auth-key` command handler:
  - Treat `positionalKey === '-'` as a stdin source (`useDashStdin`), separate from a literal positional key.
  - Reject if total sources (`fromFile`, `flags.stdin`, `useDashStdin`, literal positional) > 1 or `positionals.length > 2`.
  - If total sources === 0: if `process.stdin.isTTY`, read via `await promptSecretFromTty('Enter Linear API key: ')`; otherwise throw the usage error.
- Update `printUsage()` to list `--from-file`, `--stdin` / `-`, and interactive `auth-key` before positional `<YOUR_LINEAR_API_KEY>`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/linear-cli.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/templates/linear-cli.mjs tests/linear-cli.test.mjs
git commit -m "feat(linear-cli): support auth-key - stdin shorthand and no-echo TTY prompt (TJ-2019)"
```

---

### Task 4: Update `linear-cli-shim.md` generator and re-sync repository references

**Files:**
- Modify: `skills/reporig/scripts/render-references.mjs:117-166`
- Modify: `tests/render-references.test.mjs:169-197`
- Sync: `.agents/references/linear-cli.mjs`, `.agents/references/linear-cli-shim.md`

**Interfaces:**
- Consumes: Updated `skills/reporig/scripts/templates/linear-cli.mjs` and `syncReferences(cwd, config)` from `skills/reporig/scripts/render-references.mjs`.
- Produces: Updated `linear-cli-shim.md` documenting `LINEAR_CLI_API_KEY`/`LINEAR_CLI_API_KEY_FILE`/`LINEAR_CLI_API_URL` precedence, removing any instruction to paste keys into chat, and synced `.agents/references/linear-cli.mjs` + `.agents/references/linear-cli-shim.md`.

- [ ] **Step 1: Write failing assertions in `tests/render-references.test.mjs`**

Update the `linear-cli-shim.md` assertions in `tests/render-references.test.mjs` to assert:
- Mentions `LINEAR_CLI_API_KEY`, `LINEAR_CLI_API_KEY_FILE`, and `LINEAR_CLI_API_URL`.
- Mentions `linear auth-key -` and interactive `linear auth-key` in the user's own terminal or writing `$APP_DATA_DIR/linear-token` directly.
- Does NOT contain `supply their personal API key` or instruct the agent to ask the user to paste an API key into chat.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/render-references.test.mjs`
Expected: FAIL because `renderLinearCliShimMd` still lists `$LINEAR_API_KEY` first and step 5 still mentions supplying a personal API key in chat.

- [ ] **Step 3: Update `renderLinearCliShimMd` in `skills/reporig/scripts/render-references.mjs` and re-sync `.agents/references/`**

- Update step 3 in `renderLinearCliShimMd` to list `$LINEAR_CLI_API_KEY`, `$LINEAR_CLI_API_KEY_FILE`, `"$APP_DATA_DIR/linear-token"`, mounted `linear-key.txt`/`.linear-key` files, and legacy fallback `$LINEAR_API_KEY` / `$LINEAR_API_KEY_FILE` (noting `LINEAR_CLI_API_URL` for custom endpoints and that `LINEAR_API_URL` is ignored).
- Update step 5 so agents never ask the user to paste an API key into chat: instruct the user to attach a private `linear-key.txt` (or `.linear-key`) project resource, run `linear auth-key` (no-echo prompt), `linear auth-key --from-file <path>`, or `linear auth-key --stdin` / `linear auth-key -` in their own terminal, or write `"$APP_DATA_DIR/linear-token"` (`0600`) directly.
- Update the command table to include `linear auth-key` (no-echo TTY prompt) and `linear auth-key --stdin` / `linear auth-key -`, marking positional `linear auth-key <YOUR_LINEAR_API_KEY>` as legacy fallback.
- Re-sync `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md` using `syncReferences` against `.agents/reporig.json`.

- [ ] **Step 4: Run targeted and full test suites**

Run: `node --test tests/render-references.test.mjs tests/linear-cli.test.mjs tests/skill-compliance.test.mjs tests/upgrades.test.mjs`
Then run full suite: `npm test`
Expected: All Linear CLI, reference rendering, skill compliance, and upgrade tests pass (note any pre-existing `tests/pack.test.mjs` npm 12 failure explicitly in the report).

- [ ] **Step 5: Commit**

```bash
git add skills/reporig/scripts/render-references.mjs tests/render-references.test.mjs .agents/references/linear-cli.mjs .agents/references/linear-cli-shim.md
git commit -m "docs(linear-cli): harden shim bootstrap guidance and sync references (TJ-2019)"
```
