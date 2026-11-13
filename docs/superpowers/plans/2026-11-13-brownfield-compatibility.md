# Brownfield Repository Compatibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable `/reporig` first-time setup on brownfield repositories to inventory existing agent instructions and skills, tailor questionnaire recommendations, and deterministically reconcile non-managed `AGENTS.md` prose, `CLAUDE.md` bridges, and pre-existing skills with user-customizable options (`TJ-1961`).

**Architecture:** Extend `inspect.mjs` with a structured `brownfield` inventory covering `AGENTS.md`/`agents.md`, `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`, `.agents/skills/`, `.claude/skills/`, and `skills-lock.json`. Add explicit reconciliation primitives to `render-agents-md.mjs` (`nonManagedHeader`, `replaceExisting`), `skills-manager.mjs` (`adoptExistingSkills`, `migrateClaudeSkills`, `pruneSkills`), and `cli.mjs apply` (6 brownfield flags with `--dry-run` previews, case-preserving `agents.md` normalization, allowlisted legacy file cleanup, and atomic rollback), then wire the full brownfield briefing and customization options into `skills/reporig/SKILL.md` and `README.md`.

**Tech Stack:** Node.js 20+ native ESM (`node:fs`, `node:path`, `node:test`, `node:assert/strict`), `git` CLI, zero external npm dependencies.

**Spec:** `docs/superpowers/specs/2026-11-13-brownfield-compatibility-design.md`

## Global Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM and `git` CLI only.
- Protected path `skills/reporig/scripts/templates/` must not be modified.
- Zero em dashes (`\u2014`) and zero spaced hyphens (`\x20--?\x20`) across all code, comments, markdown docs, specs, plans, and tests (never use indented hyphen bullets; use `  1.` for nested lists).
- Existing `cli.mjs` invocations without brownfield flags must remain 100% backward-compatible.
- `.claude/skills` symlink deduplication: skip counting or mutating `.claude/skills` whenever `fs.realpathSync` shows it resolves to `.agents/skills`.
- Pre-commit gate: `npm test` must pass with zero failures before every commit.

## Review Focus

1. **Shell comments inside fenced code blocks in `AGENTS.md` / `CLAUDE.md` mistaken for headings:** `extractMarkdownHeadings` must ignore `# ...` lines inside ```` ``` ```` or `~~~` code blocks so shell snippets are never reported as document headings (tested in Task 1 `tests/inspect.test.mjs`).
2. **Single custom skill sharing a generic name with a curated spine (such as `.agents/skills/code-review/SKILL.md`):** Without `skills-lock.json`, a single matching spine skill name on disk must stay in `customSkills` rather than falsely classifying the repo as having `mattpocock/skills` installed, whereas 2 or more matching spine skills classify under `recognizedPacks` (tested in Task 1 `tests/inspect.test.mjs`).
3. **Adopting or pruning a symlinked skill folder pointing outside `.agents/skills/`:** Replacing or pruning `.agents/skills/<name>` when it is a directory symlink must `unlinkSync` the link itself without deleting files inside the external target directory (tested in Task 3 `tests/skills-manager.test.mjs`).
4. **Disallowed or traversal paths passed to `--remove-legacy-files`:** Passing `package.json`, `AGENTS.md`, or `.cursor/rules/../../secret.txt` to `--remove-legacy-files` must fail with exit code `1` before mutating any file on disk (tested in Task 4 `tests/cli-e2e.test.mjs`).
5. **Pack clone failure during brownfield `apply` after normalizing `agents.md` -> `AGENTS.md` and replacing `CLAUDE.md`:** Rollback must restore the original lowercase `agents.md` filename/content and original `CLAUDE.md` prose while keeping `.cursorrules` intact and writing no `.agents/reporig.json` (tested in Task 4 `tests/cli-e2e.test.mjs`).

---

### Task 1: Full Brownfield Footprint Detection in `inspect.mjs`

**Files:**
- Modify: `skills/reporig/scripts/inspect.mjs:1-6,873-1015`
- Modify: `tests/inspect.test.mjs:13-29,98-135,500-508`

**Interfaces:**
- Consumes: `CURATED_SPINES` and `CURATED_SKILLS` from `skills/reporig/scripts/catalog.mjs`; `hasValidReporigFence` from `skills/reporig/scripts/render-agents-md.mjs`
- Produces:
  1. `findCaseInsensitiveRootFile(rootDir, canonicalName) -> { exists: boolean, filename: string | null, fullPath: string | null }` (exported from `inspect.mjs` for reuse in `cli.mjs`)
  2. `extractMarkdownHeadings(markdown, limit = 25) -> string[]` (exported helper ignoring `#` lines inside ```` ``` ```` or `~~~` fences)
  3. `inspectRepo(cwd)` returning top-level `brownfield: { hasFootprint, instructionFiles: { agentsMd, claudeMd, cursorRules, copilotInstructions }, skills: { agentsSkills, claudeSkills, claudeSkillsIsSymlinkToAgents, skillsLock, recognizedPacks, customSkills } }`, plus case-insensitive `existingFiles.agentsMd` and `existingFiles.claudeMd`

- [ ] **Step 1: Write failing brownfield inspection tests in `tests/inspect.test.mjs`**

1. Add `'brownfield'` to `EXPECTED_TOP_KEYS` in `tests/inspect.test.mjs`, and assert `result.brownfield.hasFootprint === false` on Fixture 1 (greenfield TS), Fixture 2 (greenfield Python), and Fixture 3 (already-rigged repo with fenced `AGENTS.md`, `@AGENTS.md\n` `CLAUDE.md`, and valid `.agents/reporig.json`).
2. Add a comprehensive brownfield test covering:
   1. Case-variant `agents.md` containing fenced bash `# shell comment` lines alongside real `# Guide` and `## Workflow` headings (`extractMarkdownHeadings` returns `['# Guide', '## Workflow']` and omits `# shell comment`).
   2. Non-bridge `CLAUDE.md` (`isBridgeOnly: false`, `hasAgentsBridge: false`) vs `@AGENTS.md\n` (`isBridgeOnly: true`, `hasAgentsBridge: true`) vs `@./AGENTS.md\n\n## Claude Notes` (`isBridgeOnly: false`, `hasAgentsBridge: true`).
   3. `.cursorrules`, `.cursor/rules/api.mdc`, and `.github/copilot-instructions.md` detection.
   4. `skills-lock.json` attributing `brainstorming` to `obra/superpowers` (`via: 'skills-lock'`) and a custom lock entry `acme/internal-pack` (`kind: 'custom'`, `url: 'https://github.com/acme/internal-pack.git'`).
   5. Catalog matching without `skills-lock.json`: a single `.agents/skills/code-review/SKILL.md` stays in `customSkills`, whereas `.agents/skills/to-spec/SKILL.md` + `.agents/skills/code-review/SKILL.md` + `.agents/skills/impeccable/SKILL.md` + `.claude/skills/deploy-helper/SKILL.md` produces `recognizedPacks` for `mattpocock/skills` and `pbakaus/impeccable` (`via: 'catalog-match'`) and `customSkills: [{ name: 'deploy-helper', locations: ['.claude/skills'] }]`.
   6. `.claude/skills` symlinked to `../.agents/skills`: `claudeSkillsIsSymlinkToAgents === true` and `claudeSkills` is `[]` (no duplicate counting).

- [ ] **Step 2: Run `tests/inspect.test.mjs` to verify it fails**

Run: `node --test tests/inspect.test.mjs`
Expected: FAIL (`EXPECTED_TOP_KEYS` mismatch and missing `result.brownfield`).

- [ ] **Step 3: Implement brownfield footprint inspection in `skills/reporig/scripts/inspect.mjs`**

1. Import `CURATED_SPINES` and `CURATED_SKILLS` from `./catalog.mjs`.
2. Implement and export `findCaseInsensitiveRootFile(rootDir, canonicalName)`: scan `fs.readdirSync(rootDir)` once; return exact match `canonicalName` if it is a file, otherwise the first case-insensitive file match (sorted lexicographically for determinism), or `{ exists: false, filename: null, fullPath: null }`.
3. Implement and export `extractMarkdownHeadings(markdown, limit = 25)`: iterate lines tracking fence state (`/^\s{0,3}(`{3,}|~{3,})/` toggling open/close on matching fence char and length); outside fences, push trimmed `/^\s{0,3}(#{1,3}\s+.+?)\s*$/` matches up to `limit`.
4. Implement `inspectBrownfield(rootDir, { reporigJsonExists })` producing the exact `brownfield` object from Spec Section 1 (including `.claude/skills` `realpathSync` symlink deduplication, `skills-lock.json` parsing, `>= 2` spine match threshold when not backed by `skills-lock.json`, shared-skill disambiguation toward active spines with `recommended: true` tie-break, and the 7-part `hasFootprint` predicate).
5. Wire `findCaseInsensitiveRootFile` into `inspectAgentsMd` and `existingFiles.claudeMd`, and return `brownfield` from `inspectRepo(cwd)`.

- [ ] **Step 4: Run `tests/inspect.test.mjs` to verify it passes**

Run: `node --test tests/inspect.test.mjs`
Expected: PASS (all tests in `inspect.test.mjs` passing, including zero em-dash/spaced-hyphen check).

- [ ] **Step 5: Commit Task 1**

```bash
git add skills/reporig/scripts/inspect.mjs tests/inspect.test.mjs
git commit -m "feat(inspect): detect full brownfield instruction and skill footprint (TJ-1961)"
```

---

### Task 2: Reconciled Non-Managed Header and `CLAUDE.md` Replacement in `render-agents-md.mjs`

**Files:**
- Modify: `skills/reporig/scripts/render-agents-md.mjs:668-801`
- Modify: `tests/render-agents-md.test.mjs:303-325,442-496`

**Interfaces:**
- Consumes: `scanFenceMarkers`, `renderManagedBlock`, `validateConfig` in `skills/reporig/scripts/render-agents-md.mjs`
- Produces:
  1. `applyAgentsMd({ existingContent = null, nonManagedHeader = null, config }) -> { content, managedLineCount, totalLineCount, appendedToUnfencedFile, reconciledNonManagedHeader, warnings }`
  2. `applyClaudeMd({ existingContent = null, includeClaudeBridge, replaceExisting = false }) -> { shouldWrite, content }`

- [ ] **Step 1: Write failing renderer tests in `tests/render-agents-md.test.mjs`**

Add unit tests in `tests/render-agents-md.test.mjs` verifying:
1. `applyAgentsMd` with `nonManagedHeader`: replaces unfenced or previously fenced `existingContent` non-managed prose with `${trimmedHeader}\n\n${managed.markdown}\n`, sets `reconciledNonManagedHeader: true` and `appendedToUnfencedFile: false`, normalizes `\r\n` and surrounding blank lines, and stays byte-for-byte idempotent when passed back into `applyAgentsMd({ existingContent: first.content, config })`.
2. Empty/whitespace-only `nonManagedHeader: '  \n '` renders `${managed.markdown}\n` cleanly.
3. Non-string `nonManagedHeader` (such as `123`) throws `/nonManagedHeader must be a string or null/`.
4. `nonManagedHeader` containing `<!-- reporig:start -->` or `<!-- reporig:end -->` on a fence line throws `/Non-managed header must not contain reporig fence markers/` (while inline backtick mentions like `` `<!-- reporig:start -->` `` remain allowed).
5. `nonManagedHeader` exceeding the 160-line total budget still populates `warnings`.
6. Default `applyAgentsMd({ existingContent, config })` returns `reconciledNonManagedHeader: false`.
7. `applyClaudeMd` with `replaceExisting: true` returns `{ shouldWrite: true, content: '@AGENTS.md\n' }` when `existingContent` has legacy prose (even if `includeClaudeBridge: false`), and `{ shouldWrite: false, content: '@AGENTS.md\n' }` when `existingContent` is already `'@AGENTS.md\n'`.

- [ ] **Step 2: Run `tests/render-agents-md.test.mjs` to verify it fails**

Run: `node --test tests/render-agents-md.test.mjs`
Expected: FAIL (`reconciledNonManagedHeader` is undefined, `nonManagedHeader` and `replaceExisting` are ignored).

- [ ] **Step 3: Implement `nonManagedHeader` and `replaceExisting` in `skills/reporig/scripts/render-agents-md.mjs`**

1. In `applyAgentsMd({ existingContent = null, nonManagedHeader = null, config })`:
   1. Validate `nonManagedHeader === null || nonManagedHeader === undefined || typeof nonManagedHeader === 'string'`; otherwise throw `new Error('nonManagedHeader must be a string or null.')`.
   2. When `typeof nonManagedHeader === 'string'`: check `scanFenceMarkers(nonManagedHeader)` and throw `new Error('Non-managed header must not contain reporig fence markers.')` if `startMatches.length > 0 || endMatches.length > 0`; compute `trimmedHeader = nonManagedHeader.replace(/\r\n/g, '\n').trim()`; set `content = trimmedHeader.length > 0 ? `${trimmedHeader}\n\n${managed.markdown}\n` : `${managed.markdown}\n``; set `reconciledNonManagedHeader = true` and `appendedToUnfencedFile = false`.
   3. Include `reconciledNonManagedHeader` on the returned object (default `false`).
2. In `applyClaudeMd({ existingContent = null, includeClaudeBridge, replaceExisting = false })`:
   1. Validate `existingContent` type when non-null.
   2. When `replaceExisting === true`, return `{ shouldWrite: existingContent !== '@AGENTS.md\n', content: '@AGENTS.md\n' }`.

- [ ] **Step 4: Run `tests/render-agents-md.test.mjs` to verify it passes**

Run: `node --test tests/render-agents-md.test.mjs`
Expected: PASS (all tests in `render-agents-md.test.mjs` passing).

- [ ] **Step 5: Commit Task 2**

```bash
git add skills/reporig/scripts/render-agents-md.mjs tests/render-agents-md.test.mjs
git commit -m "feat(renderer): support reconciled non-managed header and CLAUDE.md replacement (TJ-1961)"
```

---

### Task 3: Brownfield Skill Adoption, `.claude/skills` Migration, and Pruning in `skills-manager.mjs`

**Files:**
- Modify: `skills/reporig/scripts/skills-manager.mjs:603-633,818-941`
- Modify: `tests/skills-manager.test.mjs:795-945`

**Interfaces:**
- Consumes: `SAFE_SKILL_NAME_RE`, `copyDirectoryFiltered`, `SUBDIR_SKILL_COPY_EXCLUDES`, `isSameDirectory` in `skills/reporig/scripts/skills-manager.mjs`
- Produces:
  1. `syncSkillPacks({ cwd, config, previousPacks = [], selfSkillDir, adoptExistingSkills = null, migrateClaudeSkills = null, pruneSkills = [], skipPackClone = false }) -> Promise<{ packs, vendoredSelf, removedDirs, adoptedDirs, migratedClaudeDirs }>`
  2. `previewBrownfieldSkillOps({ cwd, config, adoptExistingSkills = null, migrateClaudeSkills = null, pruneSkills = [], skipSkills = false }) -> { adoptSkills, wouldAdoptDirs, wouldMigrateClaudeDirs, wouldPruneDirs }` (pure read-only helper for `cli.mjs apply --dry-run` using catalog/known skill names and existing disk folders without network cloning)

- [ ] **Step 1: Write failing brownfield skill-sync tests in `tests/skills-manager.test.mjs`**

Add tests in `tests/skills-manager.test.mjs` verifying:
1. **Default vs `adoptExistingSkills: 'all'` and selective array:** Without `adoptExistingSkills`, pre-existing `.agents/skills/brainstorming` causes `obra/superpowers` to install `superpowers-brainstorming`; with `adoptExistingSkills: 'all'` (or `['brainstorming']`), `brainstorming` is replaced in place (`installedDirs` contains `'brainstorming'`, `adoptedDirs` equals `['brainstorming']`, zero `superpowers-brainstorming` directory created), while an unrelated custom skill `.agents/skills/local-helper` remains untouched.
2. **Symlinked external skill safety:** Pre-existing symlink `.agents/skills/brainstorming -> <externalDir>` with `<externalDir>/keep.txt`: adopting `brainstorming` (or passing `pruneSkills: ['brainstorming']`) unlinks `.agents/skills/brainstorming` and leaves `<externalDir>/keep.txt` intact on disk.
3. **`.claude/skills` migration and cleanup (`migrateClaudeSkills: 'all'`):** Pre-existing `.claude/skills/claude-only-helper/SKILL.md` (custom) and `.claude/skills/brainstorming/SKILL.md` (stale pack duplicate): running `syncSkillPacks` with `adoptExistingSkills: 'all'` and `migrateClaudeSkills: 'all'` copies `claude-only-helper` into `.agents/skills/claude-only-helper/SKILL.md`, installs upstream `brainstorming` into `.agents/skills/brainstorming/SKILL.md`, removes both from `.claude/skills/`, removes the now-empty `.claude/skills` and `.claude` directories, and returns `migratedClaudeDirs: ['claude-only-helper']`.
4. **`.claude/skills` symlink guard:** When `.claude/skills` is already a symlink pointing to `../.agents/skills`, `migrateClaudeSkills: 'all'` and `pruneSkills` do not delete `.agents/skills` contents or break the symlink.
5. **`pruneSkills` + `skipPackClone: true`:** Offline run with `skipPackClone: true`, `migrateClaudeSkills: 'all'`, and `pruneSkills: ['legacy-pack-skill']` migrates custom `.claude/skills/custom-one` to `.agents/skills/custom-one`, deletes `.agents/skills/legacy-pack-skill`, and leaves `.claude/skills/uninstalled-pack-skill` intact if not copied to `.agents/skills/`.
6. **Unsafe names rejected:** Passing `../escape` in `adoptExistingSkills`, `migrateClaudeSkills`, or `pruneSkills` throws `/Unsafe skill directory name/`.

- [ ] **Step 2: Run `tests/skills-manager.test.mjs` to verify it fails**

Run: `node --test tests/skills-manager.test.mjs`
Expected: FAIL (`adoptedDirs` and `migratedClaudeDirs` are undefined, `brainstorming` still collision-prefixes to `superpowers-brainstorming`).

- [ ] **Step 3: Implement brownfield skill adoption, migration, pruning, and dry-run preview in `skills/reporig/scripts/skills-manager.mjs`**

1. Add helper `removeEntrySafe(targetPath)` using `fs.lstatSync`: if `isSymbolicLink()`, call `fs.unlinkSync(targetPath)`; else call `fs.rmSync(targetPath, { recursive: true, force: true })`. Use `removeEntrySafe` inside `installDiscoveredSkill`, Stage 2 cleanup, `pruneSkills`, and `.claude/skills` cleanup.
2. Add validator `normalizeSkillFilterOption(option, label)` accepting `null`/`undefined`, `'all'`, or an array of `SAFE_SKILL_NAME_RE` strings (filtering out `'reporig'`, throwing on unsafe names), and `normalizePruneList(list)` accepting an array of `SAFE_SKILL_NAME_RE` strings (ignoring `'reporig'`, throwing on unsafe names).
3. Implement Stages 1 through 6 in `syncSkillPacks` per Spec Section 3 (supporting `skipPackClone = false`), returning `{ packs, vendoredSelf, removedDirs, adoptedDirs, migratedClaudeDirs }`.
4. Export `previewBrownfieldSkillOps({ cwd, config, adoptExistingSkills = null, migrateClaudeSkills = null, pruneSkills = [], skipSkills = false })` for read-only `--dry-run` reporting (predicting `wouldAdoptDirs` from existing `.agents/skills/` folders that match configured pack catalog skills or `'all'`, `wouldMigrateClaudeDirs` from separate `.claude/skills/`, and `wouldPruneDirs` from existing folders matching `pruneSkills`).

- [ ] **Step 4: Run `tests/skills-manager.test.mjs` to verify it passes**

Run: `node --test tests/skills-manager.test.mjs`
Expected: PASS (all tests in `skills-manager.test.mjs` passing).

- [ ] **Step 5: Commit Task 3**

```bash
git add skills/reporig/scripts/skills-manager.mjs tests/skills-manager.test.mjs
git commit -m "feat(skills): add brownfield skill adoption, claude migration, and pruning (TJ-1961)"
```

---

### Task 4: Brownfield CLI Flags, Case Normalization, Allowlisted Cleanup, and Rollback in `cli.mjs`

**Files:**
- Modify: `skills/reporig/scripts/cli.mjs:12-30,234-250,399-705`
- Modify: `tests/cli-e2e.test.mjs:711-1132`

**Interfaces:**
- Consumes: `findCaseInsensitiveRootFile` from `./inspect.mjs`; `applyAgentsMd`, `applyClaudeMd` from `./render-agents-md.mjs`; `syncSkillPacks`, `previewBrownfieldSkillOps` from `./skills-manager.mjs`
- Produces: `cli.mjs apply` supporting `--non-managed-header <path>`, `--replace-claude-md`, `--adopt-skills <all|csv>`, `--migrate-claude-skills <all|csv>`, `--prune-skills <csv>`, and `--remove-legacy-files <csv>` across both `--dry-run` and live `apply` with full rollback

- [ ] **Step 1: Write failing E2E brownfield tests in `tests/cli-e2e.test.mjs`**

Add E2E tests in `tests/cli-e2e.test.mjs` verifying:
1. **Full brownfield lifecycle (`inspect` -> `preset` -> `apply --dry-run` -> `apply`):**
   1. Fixture repo with lowercase `agents.md` (unfenced rules), `CLAUDE.md` (legacy rules), `.cursorrules`, `.cursor/rules/legacy.mdc`, `.github/copilot-instructions.md`, `skills-lock.json`, `.agents/skills/brainstorming/SKILL.md` (stale v0), `.agents/skills/my-custom/SKILL.md`, and `.claude/skills/claude-custom/SKILL.md`.
   2. `cli.mjs inspect` reports `brownfield.hasFootprint === true`, `brownfield.instructionFiles.agentsMd.filename === 'agents.md'`, recognized `obra/superpowers`, and both custom skills.
   3. `cli.mjs apply --dry-run` with `--non-managed-header <scratch-header.md> --replace-claude-md --adopt-skills all --migrate-claude-skills all --prune-skills old-unused --remove-legacy-files .cursorrules,.cursor/rules/legacy.mdc,skills-lock.json` mutates zero files on disk and reports `agentsMd.reconciledNonManagedHeader: true`, `agentsMd.wouldNormalizeCaseFrom: 'agents.md'`, `claudeMd.replacedExisting: true`, `legacyFilesWouldRemove: ['.cursor/rules/legacy.mdc', '.cursorrules', 'skills-lock.json']`, and `skills.wouldMigrateClaudeDirs: ['claude-custom']`.
   4. Live `cli.mjs apply` with the same flags normalizes root entry casing to `AGENTS.md` (verified via `fs.readdirSync(targetRepo)`), writes the reconciled header + managed block, replaces `CLAUDE.md` with `'@AGENTS.md\n'`, adopts `brainstorming` in place without `superpowers-brainstorming`, migrates `claude-custom` into `.agents/skills/claude-custom`, preserves `my-custom`, deletes the 3 allowlisted legacy files while keeping `.github/copilot-instructions.md` (not listed in `--remove-legacy-files`), and subsequent `inspect` reports `mode: 'update'` with `brownfield.hasFootprint === false` (once `.github/copilot-instructions.md` is absent or tested separately).
2. **Allowlist & input validation errors:** Passing `--remove-legacy-files package.json`, `--remove-legacy-files .cursor/rules/../../outside.txt`, empty `--non-managed-header ""`, missing `--non-managed-header /nope.md`, or unsafe `--adopt-skills ../bad` exits `1` with structured JSON `{ ok: false, error }` and leaves all files untouched.
3. **Brownfield rollback on pack clone failure:** On a repo with lowercase `agents.md`, prose `CLAUDE.md`, and `.cursorrules`, running `cli.mjs apply` with `--non-managed-header`, `--replace-claude-md`, `--remove-legacy-files .cursorrules`, and an unreachable pack URL exits `1` and rolls back `agents.md` (exact lowercase filename in `fs.readdirSync` and original content), original `CLAUDE.md`, and `.cursorrules`, with no `.agents/reporig.json`.

- [ ] **Step 2: Run `tests/cli-e2e.test.mjs` to verify it fails**

Run: `node --test tests/cli-e2e.test.mjs`
Expected: FAIL (`Unknown option '--non-managed-header'`).

- [ ] **Step 3: Implement brownfield flags, case-preserving rename, legacy file allowlist, and rollback in `skills/reporig/scripts/cli.mjs`**

1. Parse the 6 new flags in `handleApply` (`'non-managed-header'`, `'replace-claude-md'`, `'adopt-skills'`, `'migrate-claude-skills'`, `'prune-skills'`, `'remove-legacy-files'`). Validate non-empty strings, load `nonManagedHeader` text when supplied, parse `'all'` vs comma-separated skill lists, and validate `--remove-legacy-files` against `/^(?:\.cursorrules|\.github\/copilot-instructions\.md|skills-lock\.json|\.cursor\/rules\/[A-Za-z0-9_.-]+)$/` (rejecting `..` or symlinks escaping `cwd`).
2. Use `findCaseInsensitiveRootFile(cwd, 'AGENTS.md')` and `findCaseInsensitiveRootFile(cwd, 'CLAUDE.md')` (also in `inferRepoHarnesses`) to read existing content and detect non-canonical casing (`wouldNormalizeCaseFrom`).
3. Implement `writeCanonicalRootFile(cwd, canonicalName, existingFilename, content)`: if `existingFilename && existingFilename !== canonicalName`, rename via `path.join(cwd, `.reporig-case-${process.pid}-${Date.now()}`)` to `canonicalName` before writing `content` (cleaning up any temp file if interrupted).
4. Extend `capturePreApplySnapshot` and `restorePreApplySnapshot` to store `existingAgentsFilename`, `existingClaudeFilename`, and `{ relPath, content }` for existing `--remove-legacy-files` entries; restore exact original filenames (via temp rename on case-insensitive filesystems) and legacy files if anything in `handleApply` throws.
5. When `skipSkills` is `true` and `migrateClaudeSkills` or `pruneSkills` is set, call `syncSkillPacks` with `skipPackClone: true` so offline brownfield skill migration/pruning still executes deterministically. Delete `--remove-legacy-files` entries only after skill sync succeeds (removing empty `.cursor/rules` / `.cursor` dirs if emptied).
6. Populate the new `--dry-run` summary fields (`agentsMd.reconciledNonManagedHeader`, `agentsMd.wouldNormalizeCaseFrom`, `claudeMd.replacedExisting`, `claudeMd.wouldNormalizeCaseFrom`, `skills.adoptSkills`, `skills.wouldAdoptDirs`, `skills.wouldMigrateClaudeDirs`, `skills.wouldPruneDirs`, `legacyFilesWouldRemove`) and live `apply` summary fields (`agentsMd.reconciledNonManagedHeader`, `agentsMd.normalizedCaseFrom`, `claudeMd.replacedExisting`, `claudeMd.normalizedCaseFrom`, `skills.adoptedDirs`, `skills.migratedClaudeDirs`, `legacyFilesRemoved`).

- [ ] **Step 4: Run full engine tests to verify green output**

Run: `npm test`
Expected: PASS (all existing and new brownfield CLI E2E tests passing).

- [ ] **Step 5: Commit Task 4**

```bash
git add skills/reporig/scripts/cli.mjs tests/cli-e2e.test.mjs
git commit -m "feat(cli): add brownfield apply flags, case normalization, and rollback (TJ-1961)"
```

---

### Task 5: Brownfield Questionnaire, Reconciliation Options, and Docs in `SKILL.md` and `README.md`

**Files:**
- Modify: `skills/reporig/SKILL.md:10-120,216-235`
- Modify: `README.md:56-90`
- Modify: `tests/skill-compliance.test.mjs:150-290`

**Interfaces:**
- Consumes: `inspect.brownfield` schema from Task 1 and `cli.mjs apply` brownfield flags from Task 4
- Produces: Updated `skills/reporig/SKILL.md` and `README.md` guiding interactive and headless brownfield setup, verified by `tests/skill-compliance.test.mjs`

- [ ] **Step 1: Write failing compliance assertions in `tests/skill-compliance.test.mjs`**

Add assertions in `tests/skill-compliance.test.mjs` verifying that `skills/reporig/SKILL.md` and `README.md`:
1. Reference `brownfield.hasFootprint`, `recognizedPacks`, and `customSkills` in Setup Mode.
2. Document all 6 brownfield `cli.mjs apply` flags (`--non-managed-header`, `--replace-claude-md`, `--adopt-skills`, `--migrate-claude-skills`, `--prune-skills`, `--remove-legacy-files`).
3. Require writing `<header-md>` to a temporary scratch file outside `<repo>/AGENTS.md` (never hand-editing `AGENTS.md` directly before `cli.mjs apply`) and offering customization options (deduplicate superset into non-managed section vs preserve verbatim vs customize; adopt overlapping skills in place vs prefix vs customize; explicit confirmation before `--remove-legacy-files`).
4. Cover non-interactive brownfield fallback behavior and pass all existing CSO, neutrality, dogfooding, and zero-em-dash / zero-spaced-hyphen checks.

- [ ] **Step 2: Run `tests/skill-compliance.test.mjs` to verify it fails**

Run: `node --test tests/skill-compliance.test.mjs`
Expected: FAIL (`SKILL.md` does not yet include `brownfield.hasFootprint` or the brownfield reconciliation options and flags).

- [ ] **Step 3: Update `skills/reporig/SKILL.md` and `README.md`**

1. In `skills/reporig/SKILL.md`:
   1. Update Core Rules 3 and 4 to note that brownfield non-managed header reconciliation is written via a scratch `<header-md>` file passed to `--non-managed-header <header-md>` only when chosen by the user, never by silently overwriting custom prose.
   2. In **Non-Interactive and Autonomous Invocations**, specify brownfield defaults when `inspect.brownfield.hasFootprint` is `true` and the caller gave no explicit prose-editing directive: preserve existing `AGENTS.md` text verbatim and pass `--adopt-skills <overlapping-recognized-skills>` when selected `skills.packs` overlap `brownfield.skills.recognizedPacks`.
   3. In **Setup Mode**, add **Brownfield Inventory (when `brownfield.hasFootprint` is `true`, or during `/reporig reset` when existing instruction files or skills are present)** before Stage 1: read detected repo-local instruction files (`AGENTS.md`/`agents.md`, non-bridge `CLAUDE.md`, `.cursorrules`, `.cursor/rules/*`, `.github/copilot-instructions.md`) and summarize what the user already has (instruction files, headings/rules, `recognizedPacks`, `customSkills`).
   4. Add brief brownfield recommendation guidance in Stages 1 to 3 (highlighting `recognizedPacks`, preserving `customSkills`, and noting which neutral preset, `prGate`, `protectedPaths`, or providers align with rules already in the repo).
   5. In **Stage 4**, add **Brownfield Reconciliation and Customization (when `brownfield.hasFootprint` is `true`)** presenting what changes are needed based on the user's Stage 1 to 3 answers plus clear options for instructions (Recommended: deduplicate workflow overlaps and consolidate the superset into scratch `<header-md>` with `--non-managed-header` + `--replace-claude-md` + confirmed `--remove-legacy-files`; Option 2: preserve verbatim; Option 3: customize) and skills (Recommended: `--adopt-skills all` + `--migrate-claude-skills all` + confirmed `--prune-skills`; Option 2: keep existing and prefix; Option 3: customize per skill), previewed via `apply --dry-run` before live `apply`.
   6. Add Anti-Rationalization and Red Flag entries against hand-editing `AGENTS.md` or running `rm -rf` on `.agents/skills/*` instead of using the brownfield `cli.mjs apply` flags.
2. In `README.md`:
   1. Update **Setup Mode** and the **Deterministic Engine CLI Reference** `apply` row to mention brownfield instruction/skill detection, reconciliation options, and the brownfield `apply` flags.

- [ ] **Step 4: Run full test suite (`npm test`)**

Run: `npm test`
Expected: PASS (all unit, integration, E2E, packaging, and compliance tests passing with `0` failures).

- [ ] **Step 5: Commit Task 5**

```bash
git add skills/reporig/SKILL.md README.md tests/skill-compliance.test.mjs
git commit -m "docs(skill): add brownfield setup questionnaire and reconciliation flow (TJ-1961)"
```
