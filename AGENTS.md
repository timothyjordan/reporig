# AGENTS.md

> Precedence: instructions in a closer subdirectory `AGENTS.md` override root rules for that subtree, and direct user instructions in chat override any conflicting file rule. Content outside `<!-- reporig:start -->` and `<!-- reporig:end -->` is owned by maintainers.

## This project

**reporig**: Portable zero-trust workflow engine and unified /reporig skill that rigs repositories with deterministic AGENTS.md rules and curated skills across AI coding harnesses. (Package manager: `npm`)

| Action | Command |
|---|---|
| Install | `npm install` |
| Unit tests | `npm test` |

- Specs and plans: `docs/superpowers/specs/` and `docs/superpowers/plans/`
- Runtime and stack: Node.js 20+ native ESM (`type: "module"`) and `git` CLI with zero external npm dependencies.
- Architecture layout:
  1. `skills/reporig/SKILL.md`: Unified `/reporig` operational playbook for Setup Mode and Update Mode.
  2. `skills/reporig/scripts/`: Deterministic CLI engine (`cli.mjs`, `catalog.mjs`, `schema.mjs`, `inspect.mjs`, `render-agents-md.mjs`, `render-references.mjs`, `skills-manager.mjs`, and `templates/linear-cli.mjs`).
  3. `tests/`: Node built-in test suites (`node --test tests/*.test.mjs`) covering schema validation, repo inspection, fenced rendering, reference generation, Linear CLI GraphQL flows, skill pack vendoring, CLI end-to-end flows, and skill compliance.
  4. `plugin.json` and `.claude-plugin/plugin.json`: Antigravity and Claude Code plugin manifests.

## Repo boundaries

- Protected or generated paths: `skills/reporig/scripts/templates/` (bundled Linear GraphQL CLI copied into target repos; update `tests/linear-cli.test.mjs` alongside any template change).

<!-- reporig:start -->
<!-- Managed by /reporig (.agents/reporig.json). Edit outside this fence or run /reporig to reconfigure. -->

## Workflow rules

1. **Sync first:** Check `git status` and pull the latest default branch from origin before starting new work.

2. **Branching:** Create a focused feature branch from the default branch before editing code; never commit directly to `main`.

3. **Intent and planning:** Write and get user approval on a spec and implementation plan in `docs/superpowers/specs/` and `docs/superpowers/plans/` before non-trivial code changes.

4. **Verification oracle:** Verify against written specs as a black-box oracle rather than mirroring implementation details. Use `testbotpro` for JS/TS changes (see `.agents/references/testbotpro-workflow.md`).

5. **Pre-commit checks:** Run `npm test` and confirm green output before committing.

6. **Commit and push cadence:** Commit atomically after each completed plan task; push the feature branch once all planned tasks and local checks pass.

7. **PR and merge gate:** Push the branch, provide step-by-step local test instructions (starting the dev server when applicable), and wait for explicit human sign-off on that test run before opening a PR via GitHub MCP or `gh pr create`; never merge without explicit user approval. Confirm GitHub Actions checks pass.

8. **Issue tracking:** Track all work in Linear (project: `reporig`) through `Todo` -> `In Progress` -> `In Review` -> `Done`. Reference exact issue IDs in commits and PRs only when directly addressed.

## Autonomy boundaries

- **Always (autonomous):** Run local read-only repo inspection, linters, typechecks, and test suites.
- **Ask first (human gate):**
  1. Install new third-party dependencies.
  2. Edit applied database migrations or public API contracts.
  3. Modify CI/CD workflows or deployment configurations.
  4. Modify any sibling or external repository.
  5. Open a pull request only after explicit human sign-off on local verification.
- **Never (hard stops):**
  1. Commit, print, or expose `.env` files, API keys, tokens, or secrets.
  2. Hand-edit lockfiles or generated directories instead of running the package manager or generator.
  3. Delete or weaken failing spec tests to force a green build without user triage.
  4. Commit directly to `main` or force-push shared branches.
- **Protected paths (ask before editing):** `skills/reporig/scripts/templates/`.

## Tooling & references

- **Harnesses:** `claude-code`, `antigravity`, `codex`, `cursor`.
- **SDLC providers:** Source: GitHub (`gh` CLI or GitHub MCP). Issues: Linear (project: `reporig`). CI: GitHub Actions.
- **Vendored skills:** Load repository skills from `.agents/skills/` (run `/reporig` to reconfigure workflows or update vendored packs).
- **Workflow spine:** Follow `obra/superpowers` skills in `.agents/skills/` across discovery, planning, implementation, and review.
- **TestBotPro (`timothyjordan/testbotpro`):** Use as the spec-only black-box test oracle for JS/TS changes.
  1. Dispatch clean subagents from the spec and public interfaces when the harness supports `cleanSubagent: true`; otherwise state an explicit advisory notice before running in-session.
  2. Commit written specs and generated Vitest or Playwright suites alongside the implementation; never weaken failing spec tests without user triage.
  3. Follow the `spec` -> `plan` -> `requests` -> `judge` -> `classify` -> `report` workflow in `.agents/references/testbotpro-workflow.md`.
- **Linear in Antigravity:** Prefer the connected Linear MCP server when available in the current session.
  1. When no Linear MCP server is connected (such as in a remote Antigravity workspace), immediately read and follow `.agents/references/linear-antigravity-shim.md`.
  2. Bootstrap `<APP_DATA_DIR>/bin/linear` from `.agents/references/linear-cli.mjs` and ask the user in chat if no `LINEAR_API_KEY` or `linear-token` exists; never hardcode keys.

## Writing style

- Use plain, direct English in specs, code comments, commit messages, PR descriptions, and documentation; avoid filler and buzzwords.
- Never use em dashes or spaced hyphens as sentence punctuation; use commas, colons, parentheses, or separate sentences instead.
<!-- reporig:end -->
