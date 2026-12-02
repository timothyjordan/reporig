# Harden `linear-cli.mjs` Template and Shim Guide (TJ-2019)

## Intent and Why

`reporig` bundles a zero-dependency Linear GraphQL CLI (`skills/reporig/scripts/templates/linear-cli.mjs`) and bootstrap guide (`linear-cli-shim.md`) into target repositories. A review of a generated repository surfaced three hardening gaps:

1. Creating an issue with `--project` and no `--team` silently picks `teams.nodes[0]`, risking misfiled issues on multi-team projects.
2. Reading generic `LINEAR_API_URL` and `LINEAR_API_KEY` collides with application-level `.dev.vars` or local mock exports in repositories that integrate with Linear.
3. Step 5 of `linear-cli-shim.md` still falls back to asking the user to paste an API key into chat for `linear auth-key <KEY>`, and `auth-key` lacks `-` stdin shorthand and a no-echo TTY prompt.

PR #18 (`c173821`) already added `auth-key --from-file`, `auth-key --stdin`, and `linear-key.txt`/`.linear-key` auto-discovery. This change closes the remaining gaps.

## Goals, Non-Goals, and Constraints

- **Goals:**
  - Fail clearly when `linear create --project <name>` resolves a multi-team project without `--team`, listing the project's team keys.
  - Prevent app-level `LINEAR_API_URL` and `LINEAR_API_KEY` exports from hijacking the CLI while keeping backwards compatibility for `LINEAR_API_KEY` env-only setups.
  - Eliminate chat-pasting instructions from `linear-cli-shim.md` and support `linear auth-key -` plus a no-echo TTY prompt when `linear auth-key` is run interactively with no arguments.
- **Non-Goals:**
  - Changing GraphQL query shapes, pagination limits, or unrelated CLI subcommands.
  - Breaking existing `<APP_DATA_DIR>/linear-token` or mounted `linear-key.txt`/`.linear-key` workflows.
- **Constraints:**
  - Zero external npm runtime dependencies (Node.js 20+ built-ins only).
  - Plain English prose with zero em dashes or spaced hyphens across template, generator, docs, and tests.
  - Protected path `skills/reporig/scripts/templates/` requires user approval before editing.

## Approaches Considered

1. **Option A: Strict `LINEAR_CLI_*` namespace only.** Read only `LINEAR_CLI_API_URL`, `LINEAR_CLI_API_KEY`, and `LINEAR_CLI_API_KEY_FILE`, ignoring generic `LINEAR_API_*` completely. Simplest precedence chain, but breaks anyone exporting `LINEAR_API_KEY` specifically for this CLI.
2. **Option B (Selected): Prefer `LINEAR_CLI_*`, drop `LINEAR_API_URL`, keep `LINEAR_API_KEY`/`LINEAR_API_KEY_FILE` as lowest-precedence fallback.** Completely blocks URL hijacking (`LINEAR_API_URL` is ignored; only `LINEAR_CLI_API_URL` overrides the default endpoint) and prevents dummy `LINEAR_API_KEY` exports from overriding `LINEAR_CLI_API_KEY`, `<APP_DATA_DIR>/linear-token`, or mounted `linear-key.txt`/`.linear-key` files, while preserving compatibility for env-only `LINEAR_API_KEY` users.

## Design

### 1. Multi-team project disambiguation (`linear create`)

In `skills/reporig/scripts/templates/linear-cli.mjs`, when `flags.team` is omitted and `resolvedProject` is set:
- Inspect `const projectTeams = resolvedProject.teams?.nodes ?? []`.
- If `projectTeams.length === 0`: throw `Project "${resolvedProject.name}" has no associated team; pass --team <KEY>.`
- If `projectTeams.length > 1`: format `teamKeys = projectTeams.map((t) => t.key || t.name || t.id).join(', ')` and throw `Project "${resolvedProject.name}" belongs to multiple teams (${teamKeys}); pass --team <KEY>.`
- If `projectTeams.length === 1`: auto-infer `teamId = projectTeams[0].id`.
- When `--team <KEY>` is passed alongside `--project`, resolve `--team` explicitly as today.

### 2. Namespaced env vars and precedence

- **Endpoint (`resolveEnvPaths`):** Use `(process.env.LINEAR_CLI_API_URL || DEFAULT_API_URL).trim()`. Ignore `process.env.LINEAR_API_URL`.
- **API key (`resolveApiKey`) precedence order:**
  1. `LINEAR_CLI_API_KEY`
  2. `LINEAR_CLI_API_KEY_FILE` (explicit path; error if unreadable or empty)
  3. `<APP_DATA_DIR>/linear-token`
  4. Mounted/staged key files (`~/upload/linear-key.txt`, `~/upload/.linear-key`, `~/linear-key.txt`, `~/.linear-key`, `./linear-key.txt`, `./.linear-key`, untracked only in cwd)
  5. `LINEAR_API_KEY` (legacy fallback)
  6. `LINEAR_API_KEY_FILE` (legacy fallback; error if unreadable or empty)

### 3. `auth-key` input hardening and `linear-cli-shim.md`

- Treat positional `-` (`linear auth-key -`) identically to `--stdin`.
- When `linear auth-key` receives no `--from-file`, no `--stdin`, and no positional argument:
  - If `process.stdin.isTTY`, read the key interactively via a no-echo raw-mode prompt on stderr (`Enter Linear API key: `), handling Enter, Backspace, and Ctrl+C cleanly.
  - If not a TTY, throw the usage error as today.
- Keep positional `linear auth-key <KEY>` as a fallback for existing scripts, but list `--from-file`, `--stdin` / `-`, and interactive `auth-key` ahead of it in `printUsage()`.
- Update `renderLinearCliShimMd` in `skills/reporig/scripts/render-references.mjs`:
  - Document the updated env var precedence (`LINEAR_CLI_API_KEY`, `LINEAR_CLI_API_KEY_FILE`, saved token, mounted key files, fallback `LINEAR_API_KEY`).
  - Update step 5 so agents never ask users to paste an API key into chat; instead instruct users to attach a private `linear-key.txt`/`.linear-key` project resource, run `linear auth-key` (or `--from-file` / `--stdin` / `-`) in their own terminal, or write `$APP_DATA_DIR/linear-token` (`0600`) directly.

### 4. Sync and Verification

- Re-sync `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md` so the repository's own references match the updated template and generator.
- Update `tests/linear-cli.test.mjs` and `tests/render-references.test.mjs` to cover all new behaviors, edge cases, and prose hygiene checks.
