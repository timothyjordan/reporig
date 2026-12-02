# Implementation Plan: Display Name Matching and UUID Validation in `linear-cli.mjs`

Spec: `docs/superpowers/specs/2026-12-02-linear-cli-assignee-resolution-design.md`
Issue: TJ-2047

## Tasks

### Task 1: Update `skills/reporig/scripts/templates/linear-cli.mjs` and `tests/linear-cli.test.mjs`
1. Add `UUID_RE` constant (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`) and a paginated `fetchUsers(ctx)` helper selecting `id`, `name`, `displayName`, and `email`.
2. Update `resolveAssigneeId(ctx, assigneeRef, { allowNullForNone = false } = {})` to:
   - Reject empty or whitespace-only input.
   - Handle `none` and `me`.
   - Pass valid UUIDs through directly without querying `users`.
   - Match users case-insensitively by `email`, then by `name` or `displayName`.
   - Throw an ambiguity error when multiple users match, or `No Linear user found matching "${trimmed}".` when none match.
3. Update `printUsage()` to document accepted `--assignee` values (`me`, `none`, email, display name, or user UUID).
4. Update the mock Linear server in `tests/linear-cli.test.mjs` to include `displayName` on users and cursor pagination on `users` queries, and add black-box tests covering all cases above.
5. Run `node --test tests/linear-cli.test.mjs` and commit atomically.

### Task 2: Update `skills/reporig/scripts/render-references.mjs` and `tests/render-references.test.mjs`
1. Update `renderLinearCliShimMd(cfg)` in `skills/reporig/scripts/render-references.mjs` to document accepted `--assignee` values (`me`, `none`, email, display name, or user UUID).
2. Add assertions in `tests/render-references.test.mjs` verifying the rendered `linear-cli-shim.md` documents those `--assignee` forms.
3. Run `node --test tests/render-references.test.mjs` and commit atomically.

### Task 3: Sync dogfooded files and run full verification
1. Sync `.agents/skills/reporig/scripts/templates/linear-cli.mjs` and `.agents/skills/reporig/scripts/render-references.mjs` from `skills/reporig/scripts/`.
2. Run `node skills/reporig/scripts/cli.mjs apply --cwd . --skip-skills` so `.agents/references/linear-cli.mjs` and `.agents/references/linear-cli-shim.md` match the updated template and renderer.
3. Run `npm test` and confirm all tests pass (including `tests/skill-compliance.test.mjs` drift and prose hygiene checks), then commit atomically.
