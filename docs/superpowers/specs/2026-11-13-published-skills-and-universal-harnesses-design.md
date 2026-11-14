# Published-Only Pack Discovery and Universal Harness Layout Design (`TJ-1967`)

## Intent and Why

`reporig` currently has two related friction points in how skills are discovered from upstream pack repositories and installed into target repositories:

1. **Upstream workspace leakage (`TJ-1967`):** When cloning a skill pack repository that has no top-level `skills/` directory (such as `timothyjordan/testbotpro`, whose published skill is its root `SKILL.md`), `discoverSkillsInClone` checks `.agents/skills/**` and `.claude/skills/**` **before** checking root `SKILL.md`. When that upstream repository was itself configured with `reporig` or `npx skills`, its `.agents/skills/` folder contains the upstream repo's own vendored workspace dependencies (18 folders in `testbotpro`, including stale copies of `superpowers`, `impeccable`, `a14y`, and `reporig`), which `reporig` mistakenly vendors into the target repo, stealing plain directory names (`impeccable`, `a14y`) and skipping the real root `SKILL.md`. In addition, per-pack `includePaths` and `excludePaths` are stripped during config validation (`schema.mjs`) and pack sync/update (`skills-manager.mjs`), removing the user's manual escape hatch.
2. **Unnecessary coding-harness prompting and missing `.claude/skills` link:** Across modern coding agents, repository rules and skills live in just two places: `AGENTS.md` + `.agents/skills/` (Antigravity, Codex, Cursor, GitHub Copilot, Gemini CLI) and `CLAUDE.md` + `.claude/skills/` (Claude Code). Asking every user which coding agents they use during Setup Mode adds ceremony and leaves Claude Code without native slash-command skill discovery unless `.claude/skills` is linked or mirrored. The only workflow artifact that previously depended on a specific harness (`antigravity`) was the bundled headless Linear GraphQL CLI fallback (`linear-cli.mjs`) when Linear is chosen as the issue tracker.

Fixing both together ensures `reporig` installs **only** the skill(s) an upstream repository actually publishes, preserves per-pack path filters end-to-end, configures every rigged repository to work out of the box across both `.agents/skills` and `.claude/skills` (plus `AGENTS.md` and `CLAUDE.md`) without asking about coding agents, and gates the bundled Linear CLI fallback on a single yes/no prompt only when Linear is selected.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Reorder pack skill discovery so canonical published layouts (`skills/**/SKILL.md` first, root `SKILL.md` second) always take precedence over `.agents/skills/` and `.claude/skills/`.
  2. Treat `.agents/skills/` and `.claude/skills/` in a cloned pack as an **installed workspace** (skipped completely unless explicitly targeted by `pack.includePaths`) whenever `<cloneDir>/.agents/reporig.json` or `<cloneDir>/skills-lock.json` exists.
  3. Support distribution-folder skill repos that compile their published skill into `.agents/skills/` or `.claude/skills/` without `reporig.json` or `skills-lock.json` (specifically `pbakaus/impeccable`), while ensuring only the repo's published skill is installed rather than any extra author-internal skills in those folders.
  4. Exclude `.claude`, `.worktrees`, and `skills-lock.json` (in addition to `.git`, `node_modules`, `tests`, `test`, `.superpowers`, and `.agents`) when copying a root `SKILL.md` repository into `.agents/skills/<name>/`.
  5. Validate and preserve optional per-pack `includePaths` and `excludePaths` arrays across `schema.mjs`, `syncSkillPacks`, `updateInstalledPacks`, and `cli.mjs apply --dry-run` without clobbering catalog defaults when omitted.
  6. Make rigged repositories universal across coding agents: always write `CLAUDE.md` (`@AGENTS.md` bridge), link `<repo>/.claude/skills -> ../.agents/skills` via relative git-trackable symlink whenever `<repo>/.agents/skills` exists (falling back to per-skill links when `<repo>/.claude/skills` is already a real user directory, or directory copies when OS symlinks are denied with `EPERM`/`EACCES`/`ENOSYS`), and remove the coding-agent interview question from `/reporig` Setup Mode and Update Mode.
  7. Add `providers.issues.includeCliFallback` (boolean) to `.agents/reporig.json` and ask a quick yes/no in Setup Mode **only** when `providers.issues.id === "linear"` (*"Include bundled zero-dependency Linear CLI fallback for remote agents without MCP?"*).
- **Non-Goals:**
  1. Calling `npx skills` at runtime; all cloning, discovery, symlinking, and mirror fallback run locally in zero-dependency Node.js + `git`.
  2. Creating vendor directories for niche editors outside `.agents/skills` and `.claude/skills` (such as `.windsurf/` or `.roo/`).
  3. Modifying the protected `skills/reporig/scripts/templates/linear-cli.mjs` script.
- **Anti-Goals:**
  1. Installing an upstream pack repository's own vendored workspace dependencies (`.agents/skills/` or `.claude/skills/` managed by `reporig` or `skills-lock.json`) into consumer repositories.
  2. Deleting or overwriting unmanaged handwritten skills in either `<repo>/.agents/skills/` or a pre-existing `<repo>/.claude/skills/` directory.
  3. Creating a dangling `<repo>/.claude/skills` symlink when `<repo>/.agents/skills` does not exist on disk (for example when `apply --skip-skills` runs in a repo with no vendored skills).

## Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM and `git` CLI only.
- Protected path `skills/reporig/scripts/templates/` must remain untouched.
- Managed `AGENTS.md` content must stay deterministic, contain zero em dashes or spaced hyphens, and fit within `<= 110` managed lines across maximal configurations.
- Backward compatibility: existing `.agents/reporig.json` files that already contain `harnesses` / `customHarnesses` (including Linear + `antigravity` configs written before `includeCliFallback` existed) must continue to validate and preserve their active Linear CLI fallback behavior without breaking on upgrade.

## Approaches Considered

### Part 1: Upstream Pack Discovery (`TJ-1967`)

1. **Approach 1A (Selected): Reorder priority (`skills/` -> root `SKILL.md` -> non-workspace `.agents`/`.claude`) + workspace manifest skip + published-name narrowing + catalog `includePaths` for `impeccable`.**
   1. Checks `skills/**/SKILL.md` first and root `SKILL.md` second, then checks `.agents/skills/` or `.claude/skills/` **only** if neither `skills/` nor root `SKILL.md` matched **and** neither `.agents/reporig.json` nor `skills-lock.json` is present (unless `pack.includePaths` explicitly opts in). When falling back to `.agents/skills/` or `.claude/skills/` without explicit `includePaths`, if one of the discovered skills matches the pack's repo slug (`fallbackName`, such as `impeccable` for `pbakaus/impeccable`), narrows the result to that single published skill, backed up by explicit `includePaths` on `CURATED_SKILLS['pbakaus/impeccable']`.
   2. *Trade-off:* Slightly more nuanced than deleting `.agents/skills` fallback outright, but handles `testbotpro` (root `SKILL.md` + `reporig.json`), `pbakaus/impeccable` (compiled into `.agents/skills/impeccable` and `.claude/skills/impeccable` without root `SKILL.md`), and non-skill app repos rigged with `reporig` (returns `[]` instead of leaking workspace skills).
2. **Approach 1B (Rejected): Skip only directories listed in upstream `.agents/reporig.json` `installedDirs`.**
   1. *Why rejected:* `reporig` self-vendors `.agents/skills/reporig/` without listing `"reporig"` in `packs[].installedDirs`, and repos using `npx skills add` (`skills-lock.json`) do not have `installedDirs` at all. Both would still match Priority 2 and block root `SKILL.md`.
3. **Approach 1C (Rejected): Delete `.agents/skills` and `.claude/skills` fallback completely.**
   1. *Why rejected:* Breaks `pbakaus/impeccable`, whose source is `skill/SKILL.src.md` and whose git-tracked `SKILL.md` lives under `.agents/skills/impeccable/SKILL.md` and `.claude/skills/impeccable/SKILL.md`.

### Part 2: Universal Repo Layout and Linear CLI Fallback

1. **Approach 2A (Selected): Always bridge `CLAUDE.md` + `.claude/skills` (relative symlink with per-skill and copy fallbacks), drop the harness question, and gate Linear CLI on a Linear-only yes/no (`providers.issues.includeCliFallback`).**
   1. Every rigged repo works natively in Claude Code, Antigravity, Codex, Cursor, and Copilot with zero agent questions. Only users who pick Linear are asked a single yes/no for the headless CLI fallback.
2. **Approach 2B (Rejected): Bundle `linear-cli.mjs` unconditionally whenever Linear is chosen.**
   1. *Why rejected:* Teams using Linear purely with local desktop MCP servers may not want a 25 KB CLI script committed to `.agents/references/` unless they use remote/cloud agents.
3. **Approach 2C (Rejected): Shell out to `npx skills add` for multi-agent directory linking.**
   1. *Why rejected:* Adds external network/npm runtime dependency, loses deterministic SHA and rollback control, and is unnecessary when `.agents/skills` + `.claude/skills` covers the target ecosystem in a few lines of native Node `fs`.

## Decisions Confirmed by User

1. **Published-only skill discovery:** Check `skills/` -> root `SKILL.md` -> `.agents/skills` or `.claude/skills` (only when the repo is not using them as an installed workspace via `.agents/reporig.json` or `skills-lock.json`), and ensure `pbakaus/impeccable` installs only its published `impeccable` skill rather than any extra author-local skills.
2. **Preserve `includePaths` and `excludePaths`:** Keep optional per-pack `includePaths` and `excludePaths` through `validate`, `apply`, and `update-skills`.
3. **Universal `.agents/skills` + `.claude/skills` + `CLAUDE.md` without asking about coding agents:** Check in a relative symlink `.claude/skills -> ../.agents/skills` (falling back to copying when symlinks cannot be created, and preserving pre-existing real `.claude/skills/` directories), always write the `CLAUDE.md` (`@AGENTS.md`) bridge, and stop asking users which coding agent they use.
4. **Linear CLI fallback prompt:** Ask a quick yes/no only when Linear is chosen: *"Include bundled zero-dependency Linear CLI fallback for remote agents without MCP?"*.
5. **Combined delivery:** Ship both pieces together now under `TJ-1967`.

## Detailed Technical Specification

### 1. Pack Skill Discovery and Copy Exclusions (`skills-manager.mjs`, `catalog.mjs`)

- **`CURATED_SKILLS['pbakaus/impeccable']` (`catalog.mjs`):**
  1. Add `includePaths: ['.agents/skills/impeccable/**', '.claude/skills/impeccable/**', 'skills/impeccable/**', 'SKILL.md']` and `excludePaths: []` (plus `includePaths: []`, `excludePaths: []` on `CURATED_SKILLS['timothyjordan/a14y']` for uniform catalog shape).
  2. In `discoverAndFilterPackSkills`, resolve `const curatedEntry = CURATED_SPINES[pack.source] ?? CURATED_SKILLS[pack.source];` so `pack.includePaths ?? curatedEntry?.includePaths ?? []` and `pack.excludePaths ?? curatedEntry?.excludePaths ?? []` apply to both curated spines and curated skills.
- **`discoverSkillsInClone(cloneDir, options)` (`skills-manager.mjs`):**
  1. **Priority 1 (`skills/**/SKILL.md`):** Unchanged; returns `discoveredInSkills` when non-empty.
  2. **Priority 2 (root `SKILL.md`):** Moved ahead of `.agents/skills` and `.claude/skills`. If `<cloneDir>/SKILL.md` exists and passes `passesPathFilters('.', 'SKILL.md', includeMatchers, excludeMatchers)`, parses frontmatter `name` (falling back to `options.fallbackName`, repo dir name, or `'skill'`) and returns `[{ name: finalName, sourceDir: resolvedCloneDir }]`.
  3. **Priority 3 (`.agents/skills/**/SKILL.md` then `.claude/skills/**/SKILL.md`):**
     1. Check `hasWorkspaceManifest = isFile(path.join(resolvedCloneDir, '.agents', 'reporig.json')) || isFile(path.join(resolvedCloneDir, 'skills-lock.json'))`.
     2. Check whether `options.includePaths` explicitly references `.agents` or `.claude` (`const explicitHiddenInclude = Array.isArray(options.includePaths) && options.includePaths.some((p) => /(?:^|\/)\.(?:agents|claude)(?:\/|$)/.test(toPosixPath(String(p))))`).
     3. If `hasWorkspaceManifest && !explicitHiddenInclude`, skip Priority 3 and return `[]`.
     4. Otherwise iterate `['.agents', '.claude']`. When `discoveredAlt.length > 0`, if `!explicitHiddenInclude` and `options.fallbackName` sanitizes to a valid `SAFE_SKILL_NAME_RE` slug `expectedSlug`, check `discoveredAlt.filter((s) => s.name === expectedSlug)`: if at least one entry matches `expectedSlug`, return only those matching entries so author-internal helper skills in `.claude/skills/` or `.agents/skills/` are ignored; otherwise return `discoveredAlt`.
- **`ROOT_SKILL_COPY_EXCLUDES` (`skills-manager.mjs`):**
  1. Expand to `new Set(['.git', 'node_modules', 'tests', 'test', '.superpowers', '.agents', '.claude', '.worktrees', 'skills-lock.json'])` so vendoring a root-`SKILL.md` repo never copies its `.claude` directory/symlink or `skills-lock.json` into `<target>/.agents/skills/<skill>/`.

### 2. Per-Pack `includePaths` and `excludePaths` Persistence (`schema.mjs`, `skills-manager.mjs`, `cli.mjs`)

- **`validateConfig` (`schema.mjs`):**
  1. On each `skills.packs[index]`, validate `includePaths` and `excludePaths` when `!== undefined`: each must be an `Array` where every element is a non-empty string (`typeof item === 'string' && item.trim().length > 0`), pushing `skills.packs[${index}].includePaths must be an array of non-empty strings.` (or `excludePaths`) otherwise.
  2. When `pack.includePaths !== undefined`, include `includePaths: pack.includePaths.map((p) => p.trim())` on the normalized pack object; when `undefined`, omit the key so `.agents/reporig.json` stays concise and catalog defaults (`CURATED_SPINES` / `CURATED_SKILLS`) still apply via `??`. Same for `excludePaths`.
- **`syncSkillPacks` & `updateInstalledPacks` (`skills-manager.mjs`) and `handleApply` `--dry-run` (`cli.mjs`):**
  1. Preserve `includePaths` and `excludePaths` (when `!== undefined`) on every returned pack entry in `syncSkillPacks`, `updateInstalledPacks`, and `dryRun` `plannedPacks`.

### 3. `.claude/skills` Link / Mirror Lifecycle (`skills-manager.mjs`, `cli.mjs`)

- Add `syncClaudeSkillsBridge({ cwd, managedDirs, removedDirs = [] })` called at the end of `syncSkillPacks`, `updateInstalledPacks`, and `cli.mjs apply --skip-skills`:
  1. Resolve `agentsSkillsDir = path.join(repoRoot, '.agents', 'skills')`, `claudeDir = path.join(repoRoot, '.claude')`, and `claudeSkillsPath = path.join(claudeDir, 'skills')`.
  2. **No dangling link guard:** If `!isDirectory(agentsSkillsDir)`, remove `claudeSkillsPath` if it is a symlink targeting `../.agents/skills` (and remove `claudeDir` if empty), then return `{ mode: 'none' }`.
  3. **Missing (`ENOENT`) or existing symlink targeting `.agents/skills`:** Ensure `claudeDir` exists. If `claudeSkillsPath` is already a valid symlink resolving to `agentsSkillsDir`, return `{ mode: 'symlink' }`. Otherwise remove any stale broken symlink and try `fs.symlinkSync('../.agents/skills', claudeSkillsPath, 'dir')`. If `symlinkSync` throws `EPERM`, `EACCES`, or `ENOSYS`, fall back to creating `claudeSkillsPath` and copying each directory from `agentsSkillsDir` (`{ mode: 'copy' }`).
  4. **Existing symlink pointing elsewhere (user custom symlink):** Leave untouched (`{ mode: 'custom-preserved' }`).
  5. **Existing real directory (`stat.isDirectory()`):** Preserve all unmanaged user entries inside `.claude/skills/`. Remove entries listed in `removedDirs` when reporig-managed, and for each `dirName` in `managedDirs` (`installedDirs` plus `'reporig'` when `<agentsSkillsDir>/reporig` exists), link `../../.agents/skills/<dirName>` (or copy with a `.reporig-mirror` marker on symlink denial) without overwriting pre-existing unmanaged directories (`{ mode: 'per-skill' }`).
- **Snapshot and rollback (`cli.mjs`):**
  1. Include pre-existing `.claude` / `.claude/skills` state in `capturePreApplySnapshot` and `restorePreApplySnapshot` so if `syncSkillPacks` throws during `cli.mjs apply`, `.claude` rolls back cleanly alongside `AGENTS.md`, `CLAUDE.md`, `.gitignore`, and `.agents/references`.

### 4. Universal Schema, `CLAUDE.md`, and `providers.issues.includeCliFallback` (`schema.mjs`, `cli.mjs`, `render-agents-md.mjs`, `render-references.mjs`, `SKILL.md`, `README.md`)

- **Schema (`schema.mjs`):**
  1. `harnesses` and `customHarnesses` become optional (legacy-compatible): `validateConfig` accepts omitted or empty `harnesses` and `customHarnesses` (`[]`), while continuing to validate non-empty values so existing `.agents/reporig.json` files remain valid. `buildConfigFromPreset` defaults `harnesses` and `customHarnesses` to `[]` unless explicitly overridden, and `cli.mjs preset` drops `inferRepoHarnesses(cwd)`.
  2. `providers.issues.includeCliFallback` (boolean): validated when provided (`typeof === 'boolean'`). When `slotVal.includeCliFallback === undefined`, defaults to `true` if `slotVal.id === 'linear' && Array.isArray(raw.harnesses) && raw.harnesses.includes('antigravity')` (preserving existing Linear + Antigravity configs on upgrade), else `false`. `buildConfigFromPreset` defaults `providers.issues.includeCliFallback` to `false`.
- **`CLAUDE.md` (`cli.mjs`, `render-agents-md.mjs`):**
  1. `applyClaudeMd` defaults `includeClaudeBridge = true`, and `cli.mjs` `handleApply` always passes `includeClaudeBridge: true` so every rigged repository receives `CLAUDE.md` (`@AGENTS.md`) automatically while preserving any existing `CLAUDE.md` content.
- **`AGENTS.md` & `.agents/references/*` (`render-agents-md.mjs`, `render-references.mjs`):**
  1. `computeReferenceFlags` sets `hasLinearCliFallback: cfg.providers.issues.id === 'linear' && cfg.providers.issues.includeCliFallback === true`.
  2. `buildToolingSection` omits the `- **Harnesses:**` bullet universally (still rendering any `customHarnesses[].notes` under `- **Adapter notes:**`), renders `- **Vendored skills:** Load repository skills from \`.agents/skills/\` (linked at \`.claude/skills/\`; run \`/reporig\` to reconfigure workflows or update vendored packs).`, and when `flags.hasLinearCliFallback` is `true` renders `- **Linear CLI fallback:**` pointing to `.agents/references/linear-cli-shim.md` and `.agents/references/linear-cli.mjs`.
  3. `render-references.mjs` replaces `'linear-antigravity-shim.md'` in `MANAGED_REFERENCE_FILES` with `'linear-cli-shim.md'` and adds `'linear-antigravity-shim.md'` to `LEGACY_MANAGED_REFERENCE_FILES` so re-applying automatically cleans up the old filename while preserving all session bootstrap instructions inside `linear-cli-shim.md`.
- **`checkPackUpdates` (`skills-manager.mjs`):**
  1. When `config.harnesses` and `config.customHarnesses` are empty, `buildHarnessNotes` returns a single universal note confirming skills in `.agents/skills/` (linked at `.claude/skills/`) load across harnesses; when legacy `harnesses` are populated, returns the matching per-harness notes.
- **`skills/reporig/SKILL.md`, `README.md`, and Dogfooded Repo Config:**
  1. Update `skills/reporig/SKILL.md` Stage 3 to `### Stage 3: SDLC Providers` (no coding-harness question), adding the Linear-only yes/no prompt (*"Include bundled zero-dependency Linear CLI fallback for remote agents without MCP?"*) for `providers.issues.includeCliFallback`, and updating Stage 4, Update Mode, the Reference JSON example, and the Anti-Rationalization table.
  2. Update `README.md` and re-apply this repository's dogfooded `.agents/reporig.json` and `AGENTS.md` (`cli.mjs apply --skip-skills`) with `providers.issues.includeCliFallback: true` and `harnesses: []`.

## Builder Calls (For Review)

1. **Root copy exclusions:** Added `.claude`, `.worktrees`, and `skills-lock.json` to `ROOT_SKILL_COPY_EXCLUDES` so vendoring a root-`SKILL.md` repo never copies that repo's `.claude` folder/symlink or lockfile into `.agents/skills/<skill>/`.
2. **Legacy upgrade compatibility:** Kept `harnesses: []` and `customHarnesses: []` as optional normalized arrays in `reporig.json`, and defaulted `providers.issues.includeCliFallback` to `true` when upgrading an older config that had `issues.id === 'linear'` + `harnesses` containing `'antigravity'`.
3. **Reference filename cleanup:** Renamed `linear-antigravity-shim.md` to `linear-cli-shim.md` and added `'linear-antigravity-shim.md'` to `LEGACY_MANAGED_REFERENCE_FILES` so `cli.mjs apply` prunes the old harness-specific filename automatically while keeping every bootstrap step intact.
4. **Pre-existing `.claude/skills/` safety:** When `.claude/skills` does not exist, create a single relative symlink `../.agents/skills`; when `.claude/skills/` is already a real directory with user files, link/mirror individual managed skill folders inside it without touching user-owned folders; when `.agents/skills` does not exist on disk (`apply --skip-skills` with no vendored skills), skip creating a dangling symlink.
