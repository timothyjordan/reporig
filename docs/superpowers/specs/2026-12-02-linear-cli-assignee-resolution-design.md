# Design Spec: Display Name Matching and UUID Validation in `linear-cli.mjs` `resolveAssigneeId`

Date: 2026-12-02
Issue: TJ-2047

## Goal

Update `resolveAssigneeId` in the bundled Linear CLI template (`skills/reporig/scripts/templates/linear-cli.mjs`) so `--assignee` accepts display names (`name` and `displayName`), validates raw user IDs as UUIDs, fails clearly on unmatched or ambiguous inputs, and documents all supported `--assignee` forms in `printUsage` and `linear-cli-shim.md`.

## Requirements

### 1. Assignee Resolution in `skills/reporig/scripts/templates/linear-cli.mjs`

Update `resolveAssigneeId(ctx, assigneeRef, { allowNullForNone = false } = {})` to resolve values in this order:

1. Trim `assigneeRef`. If the trimmed value is empty, throw an error (`Invalid --assignee: value cannot be empty.`).
2. If case-insensitive `none`, return `allowNullForNone ? null : undefined`.
3. If case-insensitive `me`, fetch the authenticated viewer via `fetchViewer(ctx)` and return `viewer.id`.
4. If the trimmed value matches a standard UUID format (`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`), return the trimmed value unchanged without querying `users`.
5. Otherwise, fetch workspace users via a paginated `fetchUsers(ctx)` helper (`first: 250`, cursor pagination via `pageInfo { hasNextPage endCursor }` up to 20 pages, selecting `id`, `name`, `displayName`, and `email`):
   - First check for exact case-insensitive `email` matches (`u.email?.trim().toLowerCase() === lower`).
   - If no email matches, check for exact case-insensitive `name` or `displayName` matches (`u.name?.trim().toLowerCase() === lower || u.displayName?.trim().toLowerCase() === lower`).
   - If exactly one user matches, return `match.id`.
   - If multiple users match, throw a clear ambiguity error listing the matching users (name and email) and instructing the caller to pass an email address or user UUID instead.
   - If no user matches, throw `No Linear user found matching "${trimmed}".`.

### 2. CLI Usage and Bootstrap Documentation

1. Update `printUsage()` in `skills/reporig/scripts/templates/linear-cli.mjs` to document the accepted `--assignee` forms: `me`, `none`, email, display name, or user UUID.
2. Update `renderLinearCliShimMd(cfg)` in `skills/reporig/scripts/render-references.mjs` so `.agents/references/linear-cli-shim.md` documents the accepted `--assignee` forms (`me`, `none`, email, display name, or user UUID).
3. Keep all prose in plain, direct English with zero em dashes and zero spaced hyphens.

### 3. Dogfooding and Tests

1. Sync this repository's dogfooded copies (`.agents/references/linear-cli.mjs`, `.agents/references/linear-cli-shim.md`, and `.agents/skills/reporig/scripts/`).
2. Add black-box unit tests in `tests/linear-cli.test.mjs` covering:
   - Case-insensitive `name` and `displayName` matching across `issues`/`list`, `create`, and `update`.
   - Case-insensitive `email` matching (including paginated users past page 1).
   - Valid UUID passthrough without querying `users`.
   - Unknown non-UUID string failing with `No Linear user found matching "..."` on `issues`, `create`, and `update`.
   - Ambiguous display name matching multiple users failing with a clear disambiguation error.
   - Empty or whitespace-only `--assignee` failing with a clear error.
   - `--help` output documenting accepted `--assignee` forms.
3. Add assertions in `tests/render-references.test.mjs` verifying `linear-cli-shim.md` documents the accepted `--assignee` forms.
