# Design: Hide `reporig`-Managed Vendored Skills from `npx skills` Discovery (`TJ-2245`)

## Intent and Why

When a repository both publishes skills (for example under `skills/` or at the repo root) and uses `reporig` to vendor workflow/craft packs into `.agents/skills/`, `npx skills add <owner>/<repo>` discovers both the published skills and every vendored skill in `.agents/skills/`. In `timothyjordan/reporig` itself, `npx skills add . --list` currently surfaces 30 skills (the 2 published skills `reporig` and `reporig-audit` plus 28 vendored skills).

`npx skills` (`skills@1.10.1`) has no `.skillsignore` file and `skills.sh.json` `paths` only adds search directories without excluding `.agents/skills/`. Its documented way to hide internal/vendored skills from discovery is setting `metadata.internal: true` in a skill's `SKILL.md` YAML frontmatter. Building this directly into `reporig` ensures newly rigged repositories, updated skill packs, and existing repositories upgraded via `/reporig update` never leak `reporig`-managed vendored skills to `npx skills` consumers.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  - Automatically stamp `metadata.internal: true` in the YAML frontmatter of every `reporig`-managed vendored `SKILL.md` inside `.agents/skills/` (all configured `skills.packs` directories plus self-vendored `reporig` and `reporig-audit`).
  - Preserve all existing YAML frontmatter fields cleanly (including existing `metadata:` blocks such as `metadata.version` in `humanizer` and `impeccable`, inline flow mappings, line endings, and BOM), and stay idempotent when `metadata.internal` is already truthy (`true`, `"true"`, or `"1"`).
  - Detect existing `reporig`-managed vendored skills missing `metadata.internal: true` during `cli.mjs check-upgrades` so `/reporig update` surfaces a clear line-item upgrade (`drift:internal-vendored-skills`) and patches those files in place during `cli.mjs apply --skip-skills` without re-cloning packs.
  - Refresh `.claude/skills` copy mirrors (when used instead of symlinks) whenever vendored `SKILL.md` files are stamped.
  - Dogfood the change on `timothyjordan/reporig` so `npx skills add . --list` discovers only `reporig` and `reporig-audit`.
- **Non-Goals:**
  - Generating or managing a root `skills-lock.json` file.
  - Adding a schema opt-out flag in `.agents/reporig.json` (no schema version bump or breaking config change).
  - Modifying unmanaged custom skills in `.agents/skills/` or published source skills in `skills/`.
- **Anti-Goals:**
  - Never mutate published skill files outside `.agents/skills/` (such as `skills/reporig/SKILL.md` or `skills/reporig-audit/SKILL.md`).
  - Never modify vendored `SKILL.md` files during `apply --dry-run` or `check-upgrades`.
  - Never leave partially stamped `SKILL.md` files behind if `cli.mjs apply` fails and rolls back.

## Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM only.
- `metadata.internal: true` must remain valid YAML parsed by `skills`'s YAML parser (`yaml` package) and must not break coding harness skill loading (Claude Code, Antigravity, Codex, Cursor, GitHub Copilot) or `npx skills list` (which reads with `includeInternal: true`).
- `release-please` version markers inside `.agents/skills/reporig/SKILL.md` must remain intact.
- All existing and new unit/E2E/compliance tests (`npm test`) must pass.
- Plain English writing style with no em dashes or spaced hyphens as sentence punctuation.

## Approaches Considered

1. **Approach 1 (Picked): Stamp `metadata.internal: true` on `reporig`-managed vendored `SKILL.md` files**
   - Uses `npx skills`'s documented public-vs-internal standard (`docs/creating-skills.md`), works across older and newer `npx skills` releases, requires no extra root file, and avoids any conflict with `reporig`'s existing `skills-lock.json` handling (`inspect.mjs`, `check-updates`, `--remove-legacy-files`).
   - Tradeoff: adds 1 to 2 lines to each vendored `SKILL.md` frontmatter, and `npx skills update --discover`'s pre-clone GitHub tree check only looks for `skills-lock.json` (actual discovery and `npx skills add` honor `metadata.internal: true`).
2. **Approach 2 (Rejected): Generate and maintain a root `skills-lock.json` (v2)**
   - Keeps vendored `SKILL.md` files byte-for-byte identical to upstream, but introduces a second root lockfile owned by another CLI (`npx skills`), requires tracking lockfile schema/hash versions across `#subpack` filters, multi-spine filtering, and self-vendored copies, and requires reworking `reporig`'s existing external `skills-lock.json` handling.

## Design Details

- **Frontmatter helpers (`skills/reporig/scripts/skills-manager.mjs`):**
  - Export `hasMetadataInternal(markdown)` and `ensureMetadataInternal(markdown)`.
  - `hasMetadataInternal` parses the YAML frontmatter block (`--- ... ---`), locates any top-level `metadata:` mapping (ignoring indented scalar blocks such as `description: |` or `>-`), and returns `true` when `internal` is `true`, `"true"`, `'true'`, `"1"`, or `'1'` (supporting both block mappings and inline `{ ... }` flow mappings).
  - `ensureMetadataInternal` returns `markdown` unchanged if there is no frontmatter block or `hasMetadataInternal` is already `true`. Otherwise it preserves BOM and CRLF/LF line endings and:
    - Merges `internal: true` into an existing block `metadata:` mapping (replacing `internal: false` or appending using the block's indentation, defaulting to 2 spaces).
    - Merges `internal: true` into an existing inline flow `metadata: { ... }` mapping.
    - Expands empty/null `metadata:` (`metadata:`, `metadata: null`, `metadata: ~`) into a block mapping with `internal: true`.
    - Appends `metadata:\n  internal: true` at the end of frontmatter when no `metadata:` key exists.
- **Stamping during skill operations (`skills/reporig/scripts/skills-manager.mjs`):**
  - Stamp `metadata.internal: true` on target `SKILL.md` in `installDiscoveredSkill`, `vendorSelfSkillDirectory`, and `cloneAndVendorSelfFromRemote` (only on the destination inside `.agents/skills/`, never on the source directory).
  - Export `listUnmarkedManagedSkills(cwd, config)` returning sorted directory names of `reporig`-managed skills currently on disk under `.agents/skills/` (`pack.installedDirs` across `config.skills.packs` plus existing `SELF_SKILL_NAMES` directories) whose `SKILL.md` has frontmatter and fails `hasMetadataInternal`.
  - Export `markManagedSkillsInternal({ cwd, config, dryRun = false })` which uses `listUnmarkedManagedSkills`, writes updated `SKILL.md` files when `!dryRun`, and returns `{ markedDirs, snapshots }` (original contents keyed by absolute path so `cli.mjs apply` can roll back on failure).
- **Apply & rollback (`skills/reporig/scripts/cli.mjs`):**
  - In `handleApply --dry-run`, compute `wouldMarkInternalDirs` via `listUnmarkedManagedSkills(cwd, config)` (read-only) and include `skills.wouldMarkInternalDirs` in the JSON output.
  - In `handleApply` (both with and without `--skip-skills`), run `markManagedSkillsInternal` on managed vendored skills before `syncClaudeSkillsBridge` (so copy-mirrored `.claude/skills` stays in sync), record original contents in rollback state so `restorePreApplySnapshot` restores them if any subsequent step throws, and include `skills.markedInternalDirs` in the JSON output.
- **Upgrade detection for `/reporig update` (`skills/reporig/scripts/upgrades.mjs`):**
  - Add `detectUnmarkedVendoredSkills(cwd, config)` called by `evaluateRepoUpgrades`. When `listUnmarkedManagedSkills(cwd, config)` is non-empty, emit a dedicated veto item:
    - `id`: `'drift:internal-vendored-skills'`
    - `kind`: `'veto'`
    - `category`: `'drift'`
    - `introducedIn`: `'unreleased'`
    - `title`: `'Hide vendored skills from npx skills discovery'`
    - `rationale`: reports how many `reporig`-managed skills in `.agents/skills/` lack `metadata.internal: true` (with a concise sample of names) and explains they are exposed to `npx skills add`.
    - `recommendedAction`: `'Add metadata.internal: true to reporig-managed vendored SKILL.md files via apply'`
    - `changesConfig`: `false`, `requiresApply`: `true`, `requiresSkillSync`: `false`, `trackInEvaluated`: `false`, `externalAction`: `null`, `unmarkedSkillDirs`.
  - In `draftUpgradedConfig`, handle accepted `'drift:internal-vendored-skills'` alongside `'drift:managed-files'` by setting `requiresApply = true` (leaving `requiresSkillSync` unchanged).
- **Docs & dogfooding:**
  - Document vendored `metadata.internal: true` behavior concisely in `skills/reporig/SKILL.md` and `README.md`.
  - Refresh `.agents/skills/reporig` and `.agents/skills/reporig-audit` and run `cli.mjs apply --cwd . --skip-skills` on this repo so all 30 vendored skills in `.agents/skills/` have `metadata.internal: true` while `skills/reporig/SKILL.md` and `skills/reporig-audit/SKILL.md` stay public.
  - Add unit, E2E, and dogfood compliance tests covering frontmatter edge cases, `apply` / `apply --skip-skills` / `--dry-run` / rollback, `update-skills`, `check-upgrades` / `draft-upgrades`, and live `npx skills add . --list` verification.

## Left to the Builder

- Exact sample-list truncation format in the `drift:internal-vendored-skills` rationale string (for example showing up to 5 skill names plus `...`).
- Exact helper decomposition inside `skills-manager.mjs` for YAML frontmatter line scanning.
