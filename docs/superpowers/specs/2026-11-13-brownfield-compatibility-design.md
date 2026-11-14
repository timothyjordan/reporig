# Brownfield Repository Compatibility Design (`TJ-1961`)

## Intent and Why

When `/reporig` runs for the first time in an existing repository (no `.agents/reporig.json` yet, or during `/reporig reset`), the repository often already contains agent instruction files (`AGENTS.md`, `agents.md`, `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`) and installed skills (`.agents/skills/*`, `.claude/skills/*`, `skills-lock.json`).

Today, `reporig` treats brownfield repositories almost like greenfield ones:
1. `inspect.mjs` only checks exact-case `AGENTS.md` line count/fence presence and directory names in `.agents/skills/`, missing `CLAUDE.md` instructions, `.cursorrules`, `.github/copilot-instructions.md`, `.claude/skills/`, and `skills-lock.json` provenance.
2. `render-agents-md.mjs` and `cli.mjs apply` can only append the managed `<!-- reporig:start -->` ... `<!-- reporig:end -->` block below an unfenced `AGENTS.md` verbatim, leaving duplicate workflow rules in `AGENTS.md` and split rules in `CLAUDE.md` unless a human cleans them up manually afterward.
3. `skills-manager.mjs` pre-claims every existing folder in `.agents/skills/` as an untouchable handwritten skill during first-time setup (`previousPacks = []`), so choosing a pack that was already installed manually or via `npx skills` creates prefixed duplicate directories (such as `superpowers-brainstorming` alongside `brainstorming`).

`TJ-1961` makes brownfield setup first-class: `/reporig` inventories what the repository already has, uses those findings to inform recommendations during the questionnaire, shows what changes are needed based on the user's answers, and offers clear options (defaulting to removing duplicative workflow rules, consolidating the project-specific superset into the non-managed section of `AGENTS.md`, bridging `CLAUDE.md`, and adopting overlapping skills cleanly in place).

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Detect the full brownfield agent footprint in `inspectRepo(cwd)`: `AGENTS.md` (including case variants like `agents.md`), `CLAUDE.md` (distinguishing `@AGENTS.md` bridge-only files from real prose), `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`, `.agents/skills/*`, `.claude/skills/*` (skipping symlinks that already resolve to `.agents/skills`), and `skills-lock.json`.
  2. Classify existing skills deterministically into `recognizedPacks` (via `skills-lock.json` provenance or catalog matching against `CURATED_SPINES` and `CURATED_SKILLS`) and `customSkills` (repo-local or unmatched skills).
  3. Update the `/reporig` Setup Mode questionnaire in `skills/reporig/SKILL.md` to brief the user upfront on what they already have, use existing instructions and skills to inform Stage 1 to 3 recommendations, and present a customization checkpoint before Stage 4 `apply`.
  4. Support deterministic brownfield reconciliation in `cli.mjs apply` (including `--dry-run` previews, budget checks, and atomic rollback):
     1. `--non-managed-header <path>`: write a reconciled, deduplicated non-managed top section above `<!-- reporig:start -->` and normalize case-variant `agents.md` to `AGENTS.md`.
     2. `--replace-claude-md`: replace migrated `CLAUDE.md` prose with `@AGENTS.md\n` (normalizing `claude.md` casing when applicable).
     3. `--adopt-skills <all|csv>`: overwrite/adopt overlapping pre-existing skill directories in `.agents/skills/` instead of creating collision-prefixed duplicates.
     4. `--migrate-claude-skills <all|csv>`: copy custom skills from `.claude/skills/` into `.agents/skills/` and clean up migrated or adopted duplicates in `.claude/skills/`.
     5. `--prune-skills <csv>`: remove user-confirmed deselected legacy pack skill directories from `.agents/skills/` (and `.claude/skills/`).
     6. `--remove-legacy-files <csv>`: optionally remove user-confirmed consolidated legacy files from a strict allowlist (`.cursorrules`, `.github/copilot-instructions.md`, `skills-lock.json`, and files under `.cursor/rules/`).
- **Non-Goals:**
  1. Building heuristic/regex prose deduplication inside Node (`render-agents-md.mjs`). Semantic comparison of existing prose against the newly selected rules belongs to the coding agent running `SKILL.md`, while `cli.mjs` validates, previews, budgets, and writes the result deterministically.
  2. Scanning files outside `<repo>` inside `cli.mjs inspect` (global `$HOME` scanning remains opt-in inside `SKILL.md`).
  3. Changing Update Mode (`mode === "update"`) when `.agents/reporig.json` already exists, except when the user explicitly triggers `/reporig reset`.
- **Anti-Goals:**
  1. Silently deleting custom repository rules, handwritten skills, or legacy instruction files without showing the user what will change and getting confirmation.
  2. Creating prefixed duplicate skill folders (`superpowers-brainstorming`) when adopting an already-installed skill pack.
  3. Hand-editing inside `<!-- reporig:start -->` and `<!-- reporig:end -->` or bypassing `cli.mjs apply --dry-run` and `cli.mjs apply`.

## Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM and `git` CLI only.
- Protected path `skills/reporig/scripts/templates/` must not be modified.
- All repository prose, comments, specs, plans, and tests must contain zero em dashes and zero spaced hyphens.
- Existing `cli.mjs` invocations without brownfield flags must remain 100% backward-compatible.
- Symlink handling must remain compatible with `.claude/skills -> ../.agents/skills` bridges so `.claude/skills` is never double-counted or broken when it points to `.agents/skills`.

## Approaches Considered

1. **Approach A (Selected): Structured `inspect` brownfield inventory + agent-synthesized header passed into deterministic `cli.mjs apply` flags.**
   1. Extend `inspect.mjs` with `brownfield` metadata. Have `SKILL.md` guide the questionnaire using those findings, synthesize the deduplicated non-managed `AGENTS.md` superset according to the user's chosen option in a scratch file, and pass explicit flags (`--non-managed-header`, `--replace-claude-md`, `--adopt-skills`, `--migrate-claude-skills`, `--prune-skills`, `--remove-legacy-files`) to `cli.mjs apply --dry-run` and `cli.mjs apply`.
   2. *Trade-off:* Adds explicit brownfield flags to `cli.mjs`, `render-agents-md.mjs`, and `skills-manager.mjs`, while keeping 100% of file mutations, `--dry-run` previews, 160-line budget checks, case normalization, skill adoption, and error rollback deterministic.
2. **Approach B (Rejected): Pure regex/heading deduplication inside `render-agents-md.mjs`.**
   1. *Why rejected:* Real-world `AGENTS.md` and `CLAUDE.md` files mix generic workflow rules ("never commit to main") and critical repo-specific commands ("run `pnpm db:seed` before integration tests") inside the same section or bullet. Keyword stripping risks deleting project knowledge or leaving duplicates behind.
3. **Approach C (Rejected): Minimal CLI changes + post-apply manual edits by the agent.**
   1. *Why rejected:* Breaks `--dry-run` accuracy and line/byte budget warnings, bypasses `cli.mjs` rollback safety if skill syncing fails, and weakens Core Rule 3 against manual `AGENTS.md` edits during apply.

## Decisions Confirmed by User

1. **Full repo agent footprint (Option 1):** Brownfield inspection and reconciliation cover `AGENTS.md` (case-insensitive), `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`, `.agents/skills/`, `.claude/skills/`, and `skills-lock.json`.
2. **Engine + skill architecture (Approach A):** Use structured `inspect` output + agent-authored non-managed header synthesis passed through deterministic `cli.mjs apply` flags with full `--dry-run` and rollback support.

## Detailed Technical Specification

### 1. Brownfield Inspection (`skills/reporig/scripts/inspect.mjs`)

Add a top-level `brownfield` key to the object returned by `inspectRepo(cwd)` (preserving all existing top-level keys and exact `existingFiles` field shapes):

```json
{
  "hasFootprint": true,
  "instructionFiles": {
    "agentsMd": {
      "exists": true,
      "filename": "agents.md",
      "hasReporigFence": false,
      "lineCount": 42,
      "headings": ["# Engineering Guide", "## Commands", "## Git Workflow"]
    },
    "claudeMd": {
      "exists": true,
      "filename": "CLAUDE.md",
      "isBridgeOnly": false,
      "hasAgentsBridge": false,
      "lineCount": 18,
      "headings": ["# Claude Instructions", "## Testing"]
    },
    "cursorRules": {
      "legacyFile": {
        "exists": false,
        "lineCount": 0,
        "headings": []
      },
      "ruleFiles": [".cursor/rules/backend.mdc"]
    },
    "copilotInstructions": {
      "exists": false,
      "lineCount": 0,
      "headings": []
    }
  },
  "skills": {
    "agentsSkills": ["brainstorming", "my-custom-check", "writing-plans"],
    "claudeSkills": ["deploy-helper"],
    "claudeSkillsIsSymlinkToAgents": false,
    "skillsLock": {
      "exists": true,
      "entries": [
        { "name": "brainstorming", "source": "obra/superpowers", "sourceType": "github" },
        { "name": "writing-plans", "source": "obra/superpowers", "sourceType": "github" }
      ]
    },
    "recognizedPacks": [
      {
        "source": "obra/superpowers",
        "url": "https://github.com/obra/superpowers.git",
        "kind": "spine",
        "matchedSkills": ["brainstorming", "writing-plans"],
        "via": "skills-lock"
      }
    ],
    "customSkills": [
      { "name": "deploy-helper", "locations": [".claude/skills"] },
      { "name": "my-custom-check", "locations": [".agents/skills"] }
    ]
  }
}
```

#### Detection Rules
1. **Case-aware root file lookup (`AGENTS.md`, `CLAUDE.md`):**
   1. Scan `fs.readdirSync(rootDir)` entries so case-insensitive variants (`agents.md`, `Agents.md`, `claude.md`) are found consistently on both Linux (case-sensitive) and macOS (case-preserving). Prefer exact `AGENTS.md` / `CLAUDE.md` if both exist on a case-sensitive filesystem.
   2. Update `existingFiles.agentsMd` and `existingFiles.claudeMd` to reflect case-insensitive existence as well, while keeping their exact return shapes (`{ exists, hasReporigFence, lineCount }` and `boolean`).
2. **Fence-aware Markdown heading extraction (`extractMarkdownHeadings(text)`):**
   1. Track fenced code blocks (` ``` ` or `~~~`) and ignore `#` lines inside code fences. Extract ATX headings level 1 to 3 (`/^\s{0,3}(#{1,3}\s+.+?)\s*$/`), capped at the first 25 headings.
3. **`CLAUDE.md` bridge classification:**
   1. `hasAgentsBridge`: `/(?:^|\s)@(?:\.\/)?AGENTS\.md(?:\s|$)/m.test(content)`.
   2. `isBridgeOnly`: `content.trim() === '@AGENTS.md' || content.trim() === '@./AGENTS.md'`.
4. **`.claude/skills` symlink deduplication:**
   1. If `.claude/skills` exists and `fs.realpathSync` of `.claude/skills` equals `fs.realpathSync` of `.agents/skills`, set `claudeSkillsIsSymlinkToAgents: true` and `claudeSkills: []` so linked skills are never counted twice. Otherwise scan valid `<name>/SKILL.md` directories in `.claude/skills/` just like `.agents/skills/`.
5. **Skill attribution (`recognizedPacks` vs `customSkills`):**
   1. Ignore `'reporig'` when classifying brownfield skills.
   2. Parse `skills-lock.json` when valid JSON with a plain `skills` object. Each key with a non-empty `source` (other than `timothyjordan/reporig`) attributes that skill to `source` (`via: "skills-lock"`). Resolve `kind` and `url` from `CURATED_SPINES` or `CURATED_SKILLS` when known; otherwise set `kind: "custom"` and derive `url` from `entry.sourceUrl` or `https://github.com/${source}.git` when `source` matches `owner/repo` (and `sourceType` is `"github"` or omitted), else `null`.
   3. For remaining unattributed on-disk skills across `.agents/skills` and `.claude/skills`:
      1. Match exact skill names against `CURATED_SKILLS` slugs (`impeccable` -> `pbakaus/impeccable`, `a14y` -> `timothyjordan/a14y`).
      2. Match against `CURATED_SPINES` `stageSkills` lists **only** when at least 2 distinct skills on disk match that spine (or 1 skill when that spine already has a `skills-lock` match), preventing a single handwritten skill named `code-review` or `tdd` from being misclassified as an entire upstream spine pack. Disambiguate shared skill names (such as `test-driven-development`) toward spines that already have unambiguous sibling matches on disk (preferring `recommended: true` on ties).
   4. Any remaining on-disk skill (excluding `'reporig'`) goes into `customSkills` with sorted `locations` (`['.agents/skills']`, `['.claude/skills']`, or both).
6. **`hasFootprint` predicate:**
   1. `true` when any of the following hold:
      1. `agentsMd.exists && (!agentsMd.hasReporigFence || !existingFiles.reporigJson)`
      2. `claudeMd.exists && !claudeMd.isBridgeOnly`
      3. `cursorRules.legacyFile.exists || cursorRules.ruleFiles.length > 0`
      4. `copilotInstructions.exists`
      5. `skills.claudeSkills.length > 0`
      6. `skills.skillsLock.exists`
      7. `!existingFiles.reporigJson && skills.agentsSkills.some((name) => name !== 'reporig')`

### 2. Renderer Support (`skills/reporig/scripts/render-agents-md.mjs`)

1. **`applyAgentsMd({ existingContent = null, nonManagedHeader = null, config })`:**
   1. When `nonManagedHeader` is `null` or `undefined`, behavior is unchanged.
   2. When `nonManagedHeader` is provided:
      1. Must be a `string` (throw descriptive `Error` otherwise).
      2. Call `scanFenceMarkers(nonManagedHeader)` and throw `Non-managed header must not contain reporig fence markers.` if `startMatches.length > 0 || endMatches.length > 0`.
      3. Normalize `trimmedHeader = nonManagedHeader.replace(/\r\n/g, '\n').trim()`.
      4. Render `content = trimmedHeader.length > 0 ? `${trimmedHeader}\n\n${managed.markdown}\n` : `${managed.markdown}\n``.
      5. Set `appendedToUnfencedFile = false` and `reconciledNonManagedHeader = true` (default `false` when `nonManagedHeader` is omitted).
      6. Run the standard `TOTAL_LINE_BUDGET` (`160`) and `TOTAL_BYTE_BUDGET` (`20_000`) checks on `content` and include any warnings in `warnings`.
2. **`applyClaudeMd({ existingContent = null, includeClaudeBridge, replaceExisting = false })`:**
   1. When `replaceExisting === true`: return `{ shouldWrite: existingContent !== '@AGENTS.md\n', content: '@AGENTS.md\n' }` regardless of prior prose in `existingContent` (and even if `includeClaudeBridge` was `false`, so consolidating a standalone `CLAUDE.md` never leaves stale unbridged rules behind).
   2. When `replaceExisting === false` (default): preserve existing behavior.

### 3. Brownfield Skill Operations (`skills/reporig/scripts/skills-manager.mjs`)

Extend `syncSkillPacks` with optional brownfield parameters (`adoptExistingSkills = null`, `migrateClaudeSkills = null`, `pruneSkills = []`, `skipPackClone = false`):

1. **Input normalization & containment:**
   1. `adoptExistingSkills`: `'all'`, an array of valid `SAFE_SKILL_NAME_RE` skill names, or `null`.
   2. `migrateClaudeSkills`: `'all'`, an array of valid `SAFE_SKILL_NAME_RE` skill names, or `null`.
   3. `pruneSkills`: array of valid `SAFE_SKILL_NAME_RE` directory names (rejecting unsafe names and ignoring `'reporig'`).
2. **Execution order (all mutations happen only after Stage 1 pack cloning succeeds):**
   1. **Stage 1:** When `!skipPackClone`, shallow-clone all `config.skills.packs` into `tempRoot` and discover/filter `keptSkills`. Collect `incomingSkillNames = new Set(stagedClones.flatMap((s) => s.keptSkills.map((k) => k.name)))`.
   2. **Stage 2:** Remove previously managed pack directories from `previousPacks` and `configuredPacks` (existing logic).
   3. **Stage 2b (`migrateClaudeSkills`):** When `migrateClaudeSkills` is set and `<cwd>/.claude/skills` is an existing directory whose `realpathSync` differs from `<cwd>/.agents/skills`:
      1. Select matching `<name>` entries in `.claude/skills` (`migrateClaudeSkills === 'all'` or included in `migrateClaudeSkills`, excluding `'reporig'`).
      2. If `.agents/skills/<name>` does not exist and (`skipPackClone` or `!incomingSkillNames.has(name)` or `<name>` is not being adopted from an incoming pack), copy `.claude/skills/<name>` into `.agents/skills/<name>` (`copyDirectoryFiltered` with `SUBDIR_SKILL_COPY_EXCLUDES`) and record `<name>` in `migratedClaudeDirs`.
   4. **Stage 2c (`pruneSkills`):** For each `dirName` in `pruneSkills`, safely remove `<cwd>/.agents/skills/<dirName>` (using `fs.unlinkSync` when `lstatSync` is a symbolic link so external symlink targets are never deleted, otherwise `fs.rmSync`) and record `dirName` in `deletedFromDisk`. Also remove `<cwd>/.claude/skills/<dirName>` when `.claude/skills` is a separate directory containing it.
   5. **Stage 3:** Self-vendor `reporig` when `!skipPackClone && selfSkillDir`.
   6. **Stage 4 (`adoptExistingSkills` claim filtering):**
      1. Read `existingFolders = listExistingSkillFolders(skillsRootDir)`.
      2. Build `adoptableSet`: when `!skipPackClone`, include every `folder` in `existingFolders` (except `'reporig'`) where `incomingSkillNames.has(folder)` AND (`adoptExistingSkills === 'all'` || `(Array.isArray(adoptExistingSkills) && adoptExistingSkills.includes(folder))`).
      3. Add all `existingFolders` **not** in `adoptableSet` (plus `'reporig'` when vendored) to `claimedDirs`.
   7. **Stage 5 (Install pack skills & safe symlink replacement):**
      1. In `installDiscoveredSkill`, if `targetPath` exists as a symbolic link (`fs.lstatSync(targetPath).isSymbolicLink()`), call `fs.unlinkSync(targetPath)` before copying so adopting over a symlink replaces the link cleanly without traversing into external directories.
      2. Record any `dirName` from `adoptableSet` installed in place into `adoptedDirs` (sorted).
   8. **Stage 6 (Clean up migrated/adopted `.claude/skills` duplicates):**
      1. When `.claude/skills` is a separate directory, for every `<name>` targeted by `migrateClaudeSkills` (and any `adoptedDirs` entry when `migrateClaudeSkills` is set), once `<cwd>/.agents/skills/<name>/SKILL.md` exists on disk, remove `<cwd>/.claude/skills/<name>` (unlinking if symlink, else `rmSync`). Remove `.claude/skills` if now empty (and `.claude` if now empty).
   9. Return `{ packs: updatedPacks, vendoredSelf, removedDirs, adoptedDirs, migratedClaudeDirs }`.

### 4. CLI Flags, Dry-Run Preview, Case Normalization, and Rollback (`skills/reporig/scripts/cli.mjs`)

Extend `cli.mjs apply` with 6 optional brownfield flags:
- `--non-managed-header <path>`: path to a UTF-8 Markdown file containing the reconciled non-managed top section for `AGENTS.md`. Reject empty flag values or missing files with `CliError`.
- `--replace-claude-md` (boolean, default `false`): replace existing `CLAUDE.md` content with `@AGENTS.md\n`.
- `--adopt-skills <all|csv>`: `'all'` or comma-separated skill directory names to adopt in place during `syncSkillPacks`.
- `--migrate-claude-skills <all|csv>`: `'all'` or comma-separated skill directory names in `.claude/skills/` to migrate/deduplicate into `.agents/skills/`.
- `--prune-skills <csv>`: comma-separated legacy skill directory names to delete.
- `--remove-legacy-files <csv>`: comma-separated repo-relative paths to delete upon apply. Validate every entry against a strict allowlist: `.cursorrules`, `.github/copilot-instructions.md`, `skills-lock.json`, or `<relPath>` matching `/^\.cursor\/rules\/[A-Za-z0-9_.-]+$/` (with path containment inside `cwd` and symlink-safe removal). Reject any path outside this allowlist with `CliError` before mutating any file.

#### Case Normalization and Rollback
1. Detect actual root filenames for `AGENTS.md` (e.g. `agents.md`) and `CLAUDE.md` (e.g. `claude.md`).
2. When writing `AGENTS.md` or `CLAUDE.md`, if an existing file had non-canonical casing (such as `agents.md`), rename via a temporary sibling path to `AGENTS.md` (so case-insensitive filesystems like macOS APFS update directory entry casing, and case-sensitive filesystems like Linux do not retain both `agents.md` and `AGENTS.md`) and write the updated content.
3. Extend `capturePreApplySnapshot` and `restorePreApplySnapshot` to snapshot original filenames + contents for `AGENTS.md`, `CLAUDE.md`, `.gitignore`, `.agents/references/*`, and any existing `--remove-legacy-files` targets. Perform `--remove-legacy-files` deletion only **after** `syncSkillPacks` succeeds (and inside the `try` block covered by rollback).
4. In `--dry-run` JSON output, add non-breaking summary fields:
   1. `agentsMd.reconciledNonManagedHeader` (boolean) and `agentsMd.wouldNormalizeCaseFrom` (`string | null`)
   2. `claudeMd.replacedExisting` (boolean) and `claudeMd.wouldNormalizeCaseFrom` (`string | null`)
   3. `skills.adoptSkills` (`'all' | string[] | null`), `skills.wouldAdoptDirs` (`string[]`), `skills.wouldMigrateClaudeDirs` (`string[]`), `skills.wouldPruneDirs` (`string[]`)
   4. `legacyFilesWouldRemove` (`string[]`)

### 5. Playbook Updates (`skills/reporig/SKILL.md` and `README.md`)

1. **Setup Mode Brownfield Inventory (Before Stage 1):**
   1. When `inspect.brownfield.hasFootprint` is `true`, read the detected repo-local instruction files (`AGENTS.md`/`agents.md`, non-bridge `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`) and present a concise **"Existing setup detected"** summary alongside stack signals:
      1. Existing instruction files, key topics/headings, and any commands, protected paths, or workflow rules already documented.
      2. Recognized skill packs (`brownfield.skills.recognizedPacks`) and custom repo skills (`brownfield.skills.customSkills`).
2. **Stages 1 to 3 Brownfield Recommendations:**
   1. Stage 1: Highlight recognized packs already present in the repo (recommending adopting them into SHA-tracked `skills.packs` if still wanted) and confirm custom repo skills will be preserved (and migrated from `.claude/skills/` if applicable).
   2. Stage 2 & Stage 3: Keep preset descriptions strictly neutral per Core Rule 6, while noting which preset, `prGate`, `autonomy.protectedPaths`, `writingStyle`, harnesses, or providers align with rules found in the repo's existing instruction files.
3. **Stage 4 Brownfield Reconciliation & Customization Options:**
   1. When `inspect.brownfield.hasFootprint` is `true`, before final `apply`, show the user **what changes will be needed** based on their Stage 1 to 3 answers and present clear options:
      1. **Instructions (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`, `.github/copilot-instructions.md`):**
         1. List which existing instructions duplicate the new managed `<!-- reporig:start -->` ... `<!-- reporig:end -->` rules vs which repo-specific/superset instructions (project overview, architecture, extra commands, repo boundaries, domain conventions) belong in the non-managed top section of `AGENTS.md`.
         2. **Option 1 (Recommended):** Deduplicate and consolidate the superset into a temporary scratch `<header-md>` file outside `<repo>`, pass `--non-managed-header <header-md>` (plus `--replace-claude-md` when folding standalone `CLAUDE.md` prose into `AGENTS.md`), and ask before passing `--remove-legacy-files` for `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`, or `skills-lock.json`.
         3. **Option 2:** Keep existing `AGENTS.md` / `CLAUDE.md` prose verbatim and append the managed fence below (omit `--non-managed-header` and `--replace-claude-md`).
         4. **Option 3:** Customize which sections or rules stay in the non-managed section before applying.
      2. **Skills (`.agents/skills/`, `.claude/skills/`):**
         1. **Option 1 (Recommended):** Pass `--adopt-skills all` to replace overlapping pack skills cleanly in place without `pack-*` prefix duplicates, pass `--migrate-claude-skills all` when `.claude/skills/` has separate skills, and ask whether to `--prune-skills` any previously installed pack skills that the user deselected in Stage 1.
         2. **Option 2:** Keep pre-existing skill folders untouched and let overlapping incoming pack skills install under prefixed names (omit `--adopt-skills`).
         3. **Option 3:** Customize adoption/migration/pruning per skill directory.
   2. Preview the exact result via `node <skill-dir>/scripts/cli.mjs apply --cwd <repo> --config <draft-json> [brownfield flags] --dry-run`, review warnings, run the real `apply`, and clean up scratch `<draft-json>` and `<header-md>` files.
4. **Non-Interactive Brownfield Runs:**
   1. Document deterministic headless behavior: honor explicit brownfield choices when provided by the caller; when not specified in a headless setup run, preserve existing `AGENTS.md` text safely (no unapproved prose deletion) while passing `--adopt-skills <recognized-overlapping-skills>` when selected `skills.packs` overlap recognized brownfield pack skills so headless setup does not create duplicate prefixed skill folders.
5. **Anti-Rationalization & Red Flags (`SKILL.md`) and `README.md`:**
   1. Add anti-rationalization entries forbidding hand-editing `AGENTS.md` or manually running `rm -rf` on `.agents/skills/*` instead of using `--non-managed-header`, `--adopt-skills`, `--migrate-claude-skills`, `--prune-skills`, and `--remove-legacy-files`.
   2. Document the new `cli.mjs apply` brownfield flags and Setup Mode brownfield behavior in `README.md`.

## Builder Calls (For Review)

1. **Spine false-positive guard in `inspect.mjs`:** When `skills-lock.json` is absent, require at least 2 matching skill directories on disk before classifying folders as one of `CURATED_SPINES`, so a single handwritten skill named `code-review` or `tdd` is treated as a `customSkill` rather than an upstream spine pack.
2. **Strict allowlist on `--remove-legacy-files`:** Restrict `--remove-legacy-files` to `.cursorrules`, `.github/copilot-instructions.md`, `skills-lock.json`, and direct files under `.cursor/rules/` so `cli.mjs apply` can never be used to delete arbitrary repository files.
3. **Case-preserving filesystem rename (`agents.md` -> `AGENTS.md`):** Rename via a temporary sibling filename when normalizing lowercase `agents.md` or `claude.md` so macOS APFS updates directory entry casing cleanly and rollback restores the exact original filename on failure.
4. **`.claude/skills` symlink compatibility:** Skip counting or mutating `.claude/skills` when `realpathSync` shows it already points to `.agents/skills`, ensuring clean compatibility with `.claude/skills -> ../.agents/skills` layouts.
