# Three-Tier Progressive Disclosure for `AGENTS.md` Design (`TJ-1960`)

**Date:** 2026-11-16
**Issue:** `TJ-1960`
**Project:** `reporig` (`github.com/timothyjordan/reporig`)

## 1. Intent and Why

A common anti-pattern in agentic repositories is treating a single root `AGENTS.md` (or `CLAUDE.md`) as the company's entire engineering wiki: hundreds of lines of architecture essays, directory trees, API conventions, database runbooks, and style rules loaded unconditionally on every turn.

Industry practice and context-engineering research converge on why monolithic root instruction files degrade agent performance and waste tokens:

1. **Transformer self-attention physics (Anthropic Context Engineering, HumanLayer instruction-budget research, Liu et al. lost-in-the-middle):** Every token in an always-on root file competes in self-attention against the user's prompt, active code diffs, and tool outputs on every single turn. Past roughly 100 to 150 simultaneous instructions, middle-context recall drops and agents begin ignoring hard safety and workflow gates.
2. **`AGENTS.md` as a table of contents, not an encyclopedia (OpenAI Harness Engineering):** Monolithic root files cause four failure modes: context crowding, attention dilution, unverifiable scope, and instant rot. Keeping root `AGENTS.md` around 100 lines as a routing map with verified pointers to modular repository docs lets agents pull deeper context just-in-time instead of just-in-case.
3. **Three-tier codified context architecture (Anthropic Agent Skills progressive disclosure specification and Vasilopoulos, *Codified Context*, arXiv:2602.20478):** Repository guidance divides cleanly into three loading tiers:
   1. **Tier 1 (Hot / Always-On Root Index):** Root `AGENTS.md` (bridged by `CLAUDE.md` via `@AGENTS.md`) plus lightweight 1-line `SKILL.md` frontmatter metadata. Loaded on every turn. Strictly bounded (`<= 100` target lines, `130` ceiling lines) and restricted to project identity, canonical commands, safety/autonomy gates, core workflow rules, and a `## Context map` of pointers.
   2. **Tier 2 (Scoped / Activated Context):** Subdirectory `<subdir>/AGENTS.md` overrides for specific packages or services, activated `.agents/skills/<name>/SKILL.md` playbooks (`<= 500` lines), and domain guides opened when a task matches a Tier 1 pointer or directory scope.
   3. **Tier 3 (Cold / On-Demand References and Scripts):** Deep procedural runbooks, shims, schemas, specs, and deterministic CLI scripts under `.agents/references/*`, `docs/*`, and skill `references/` or `scripts/`, read or executed via tool calls only when an edge case or step demands them.

`reporig` already renders fenced workflow rules and a handful of shims in `.agents/references/`, yet three gaps remain:
1. Assembled `AGENTS.md` files do not scaffold a Tier 1 `## Context map` routing index, carry looser line budgets (`160` total / `110` managed), and still inline multi-line tool bootstrap details that belong in `.agents/references/`.
2. Users have no standalone slash command to evaluate an existing repository (rigged or unrigged) against the three-tier progressive disclosure model and get actionable recommendations.
3. Setup Mode only deduplicates overlapping rules in brownfield `AGENTS.md` headers rather than extracting inline wiki bloat into Tier 2/3 files with pointers, and Update Mode (`check-upgrades`) does not evaluate or migrate bloated non-managed `AGENTS.md` sections at all.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals

1. **Assemble `AGENTS.md` strictly as a Tier 1 routing index:** Tighten budgets (`<= 100` target lines, `130` line ceiling, `85` managed line ceiling, `16,000` byte ceiling), compress verbose managed shim blocks into 1-line pointers to `.agents/references/*`, scaffold a `## Context map` section in new headers, validate local pointer targets, and dogfood this layout on `reporig`'s own `AGENTS.md`.
2. **Ship `/reporig-audit` (`skills/reporig-audit/SKILL.md`) plus `/reporig audit`:** Expose a dedicated, auto-vendored slash command across Claude Code, Antigravity, Codex, and Cursor (backed by a deterministic `cli.mjs audit` subcommand) that evaluates any repository's Tier 1, Tier 2, and Tier 3 context health read-only and outputs prioritized, file-specific recommendations.
3. **Adapt existing `AGENTS.md` files during both Setup Mode and Update Mode:** Update stale project facts, deduplicate overlaps with the managed `reporig` fence, extract inline wiki/runbook sections into `.agents/references/<slug>.md` (or `<subdir>/AGENTS.md` for directory-scoped rules, while linking existing `docs/*` files in place), and replace extracted prose with concise Tier 1 `## Context map` pointers, previewed via `--dry-run` and applied atomically.

### Non-Goals

1. Blindly auto-splitting `AGENTS.md` headings via regex without distinguishing stale commands and duplicate workflow prose from real domain reference material.
2. Mutating repository files when running `/reporig-audit` (evaluation is strictly read-only and hands off to `/reporig` when the user wants to apply changes).
3. Modifying the protected `skills/reporig/scripts/templates/linear-cli.mjs` file.

### Anti-Goals

1. **Polluting public documentation sites:** Never dump extracted agent-internal runbooks into `docs/` automatically when `docs/` may power a public VitePress, Mintlify, or Docusaurus site; link existing `docs/*` files in place and default newly extracted agent references to `.agents/references/<name>.md`.
2. **Duplicating the Node engine across skills:** Never copy `scripts/*.mjs` into `skills/reporig-audit/`; `reporig-audit` invokes `reporig`'s CLI engine so npm packages, plugins, and self-vendored `.agents/skills/` stay single-sourced.
3. **Silently rewriting human prose in headless runs or re-nagging after a user veto:** Never rewrite non-managed `AGENTS.md` sections without user approval in interactive runs (or explicit caller flags in non-interactive runs), and persist `hygiene:progressive-disclosure` in `evaluatedUpgrades` when declined so Update Mode never nags repeatedly.

## 3. Constraints

- **Runtime and dependencies:** Node.js 20+ native ESM (`"type": "module"`) and `git` CLI with zero external npm dependencies.
- **Backward compatibility:** Preserve existing `inspectRepo` top-level JSON keys (`EXPECTED_TOP_KEYS`, including `stackSignals` added in PR #10), `.agents/reporig.json` schema validity (including `selectedSkills` and `#subpack` sources), and existing `cli.mjs` subcommand contracts.
- **Dry-run and rollback integrity:** Every file mutation during progressive disclosure adaptation (`AGENTS.md`, `CLAUDE.md`, `.agents/references/<name>.md`, `<subdir>/AGENTS.md`, legacy file removal) must accept scratch inputs outside target paths, preview cleanly under `cli.mjs apply --dry-run` with zero disk writes, and roll back cleanly if a later step (such as skill cloning) fails.
- **Writing style and secret hygiene:** Plain, direct English with zero em dashes, zero spaced hyphens, and zero secret tokens across all code, skills, specs, plans, tests, and dogfooded artifacts.
- **Protected paths:** Do not edit `skills/reporig/scripts/templates/`.

## 4. Approaches Considered

1. **Approach 1 (Selected): Deterministic `cli.mjs audit` Engine + Atomic Extraction Flags on `cli.mjs apply` + Sibling `reporig-audit` Skill.**
   1. *How it works:* Adds `skills/reporig/scripts/audit.mjs` (`cli.mjs audit --cwd <repo>`) to compute deterministic 3-tier budgets, section breakdowns, pointer resolution, unindexed doc discovery, and skill diagnostics. Extends `cli.mjs apply` with repeatable scratch-staged flags (`--write-reference <name>=<file>` and `--write-scoped-agents <rel-dir>=<file>`), integrates a live `hygiene:progressive-disclosure` detector into `upgrades.mjs`, and ships `skills/reporig-audit/SKILL.md` auto-vendored alongside `reporig` without duplicating scripts.
   2. *Why chosen:* Preserves `reporig`'s zero-trust determinism, `--dry-run` safety, and rollback guarantees while letting the agent combine deterministic audit data with semantic judgment (updating stale info, deleting duplicate rules, and extracting real Tier 2/3 knowledge) under human review.
2. **Approach 2: Prompt-Driven Audit and Direct Agent File Writes Before `cli.mjs apply`.**
   1. *Trade-off:* Minimal JS changes, rejected because LLMs miscount lines/tokens, miss broken links, and writing `.agents/references/*.md` outside `cli.mjs apply` mutates the repository prior to `--dry-run` and bypasses rollback.
3. **Approach 3: Purely Mechanical Markdown Heading Splitter (`cli.mjs apply --auto-split`).**
   1. *Trade-off:* Zero LLM synthesis needed, rejected because slicing every `##` heading over `N` lines mechanically archives stale commands and duplicate workflow rules into `.agents/references/` instead of updating or deduplicating them against the new managed fence.

## 5. Detailed Design

### 5.1 Tier 1 Assembly in `render-agents-md.mjs`

1. **Tightened exported Tier 1 constants:**
   1. `TARGET_TOTAL_LINE_BUDGET = 100`
   2. `MANAGED_LINE_BUDGET = 85` (tightened from `110`)
   3. `TOTAL_LINE_BUDGET = 130` (tightened from `160`)
   4. `TOTAL_BYTE_BUDGET = 16_000` (tightened from `20_000`)
   5. Budget warnings in `renderManagedBlock` and `applyAgentsMd` reference these updated ceilings (`85` lines, `130` lines, `16000` bytes) and direct maintainers to extract detailed sections into `.agents/references/` or scoped `<subdir>/AGENTS.md` pointers.
2. **Compressed managed `## Tooling & references` pointers (`buildToolingSection`):**
   1. **Linear CLI fallback:** Replace the 3-line numbered bootstrap block with a single pointer line that still names both managed files:
      `- **Linear CLI fallback:** Prefer the connected Linear MCP server; when unavailable in remote sessions, read and follow \`.agents/references/linear-cli-shim.md\` to bootstrap \`.agents/references/linear-cli.mjs\` (never hardcode keys).`
   2. **Multi-spine stage precedence:** Replace the 5-line nested stage list with a concise 1-line summary pointer to `.agents/references/spine-precedence.md` using PR #10's `selectedSkills`-filtered `formatSpineStageSummary(stage, owner, spinePacks)`:
      `- **Spine precedence:** Follow \`.agents/references/spine-precedence.md\` for multi-spine stage routing (${stageSummaries.join('; ')}).`
   3. **Craft and verification pack list (post-PR #10 catalog expansion):** PR #10 expanded `CURATED_SKILLS` from 2 to 18 packs (pre-selecting 5 to 11 packs on full-stack repos, with `#subpack` keys), and every installed skill in `.agents/skills/` already injects its own Tier 1 YAML frontmatter description. Remove the legacy special-cased prose blurbs for `pbakaus/impeccable` and `timothyjordan/a14y` in `buildToolingSection` (retaining `computeReferenceFlags` keys for backward compatibility): when `1..5` non-spine packs are configured, render `- **Craft and domain packs:** Apply \`<source1>\`, \`<source2>\`, ... from \`.agents/skills/\`.`; when `> 5` non-spine packs are configured, list the first 5 backticked sources followed by `(and <N> more in \`.agents/reporig.json\`)` so Tier 1 `AGENTS.md` stays concise regardless of how many `#subpack` entries are enabled.
3. **Tier 1 `## Context map` in scaffolded headers (`buildScaffoldedHumanHeader`):**
   1. Update the precedence callout at the top of scaffolded `AGENTS.md` to state the three-tier contract explicitly: closer subdirectory `AGENTS.md` files override root rules for their subtree, direct user chat instructions override file rules, and root `AGENTS.md` stays a concise Tier 1 map pointing to deeper docs in `.agents/references/` or `docs/`.
   2. Replace the loose `- Specs and plans:` bullet under `## This project` with a dedicated `## Context map` section between `## This project` and `## Repo boundaries`:
      1. When `providers.specs.id !== 'none'`, emit `- **Specs and plans:** Read and write approved specs and implementation plans in <specsHome>.`
      2. Accept an optional `contextPointers` array (`Array<{ label: string, path: string }>`) on `applyAgentsMd({ existingContent, nonManagedHeader, config, contextPointers })` so greenfield/unrigged `cli.mjs apply` runs can populate discovered pointers (existing `docs/*.md` guides, custom `.agents/references/*.md`, and nested `<subdir>/AGENTS.md` files), or emit `- **Deep references:** Add topic pointers here (\`.agents/references/<topic>.md\` or \`docs/<topic>.md\`) instead of inlining long guides.` when no repo docs exist yet.
4. **Dogfooding on `timothyjordan/reporig`:**
   1. Extract the detailed module-by-module `Architecture layout` list from root `AGENTS.md` into `.agents/references/architecture.md`.
   2. Update root `AGENTS.md` to include `## Context map` pointing to `docs/superpowers/specs/`, `docs/superpowers/plans/`, `.agents/references/architecture.md`, and `.agents/references/linear-cli-shim.md`, bringing `reporig`'s own `AGENTS.md` well under 100 lines.
   3. Preserve PR #10's `0.1.2` version stamp and `signal:curated-skill:*` entries in dogfooded `.agents/reporig.json` (`evaluatedUpgrades`) so `npm test`, `check-upgrades`, and `cli.mjs audit --cwd .` all pass with zero warnings.

### 5.2 Deterministic Audit Engine (`skills/reporig/scripts/audit.mjs` + `cli.mjs audit`)

Create `skills/reporig/scripts/audit.mjs` exporting `auditRepo(cwd, options = {})` and wire `node <skill-dir>/scripts/cli.mjs audit [--cwd <repo>]` into `SUBCOMMANDS` in `cli.mjs`.

`auditRepo(cwd)` works on both rigged and unrigged repositories without mutating any files and returns deterministic JSON:

```json
{
  "ok": true,
  "status": "healthy | needs-recommendations | needs-migration",
  "needsProgressiveDisclosureMigration": false,
  "budgets": {
    "targetLines": 100,
    "ceilingLines": 130,
    "managedCeilingLines": 85,
    "ceilingBytes": 16000,
    "nonManagedSectionLineLimit": 25,
    "nestedAgentsLineLimit": 100,
    "skillBodyLineLimit": 500,
    "skillCountAdvisoryLimit": 40,
    "skillMetadataTokenLimit": 3000
  },
  "tier1": {
    "agentsMd": {
      "exists": true,
      "filename": "AGENTS.md",
      "hasReporigFence": true,
      "totalLines": 72,
      "nonManagedLines": 28,
      "managedLines": 43,
      "bytes": 3850,
      "hasContextMap": true,
      "sections": [
        {
          "heading": "## This project",
          "level": 2,
          "startLine": 5,
          "endLine": 14,
          "lineCount": 10,
          "codeBlockLines": 0,
          "hasAsciiTree": false,
          "exceedsSectionLimit": false
        }
      ]
    },
    "otherAlwaysOnFiles": [
      { "path": "CLAUDE.md", "kind": "claude-non-bridge", "lineCount": 42, "bytes": 1620 }
    ],
    "alwaysOnTotalLines": 114,
    "alwaysOnTotalBytes": 5470,
    "estimatedAlwaysOnTokens": 1368,
    "combinedAlwaysOnTokens": 1988,
    "pointers": {
      "referencedPaths": [
        { "path": ".agents/references/architecture.md", "exists": true, "line": 17 }
      ],
      "brokenPointers": [],
      "unindexedDocs": []
    }
  },
  "tier2": {
    "nestedAgentsMd": [
      { "path": "packages/api/AGENTS.md", "lineCount": 34, "exceedsLimit": false }
    ],
    "scopedRuleFiles": [".cursor/rules/frontend.mdc"],
    "workspacePackages": ["packages/api", "packages/web"],
    "skills": {
      "installedCount": 8,
      "estimatedMetadataTokens": 620,
      "unfilteredMultiSkillPacks": [],
      "oversizedSkills": [],
      "separateClaudeSkills": []
    }
  },
  "tier3": {
    "managedReferences": [
      { "path": ".agents/references/linear-cli-shim.md", "lineCount": 36 }
    ],
    "customReferences": [
      { "path": ".agents/references/architecture.md", "lineCount": 28 }
    ],
    "repoDocs": ["docs/architecture.md"]
  },
  "findings": []
}
```

#### Detection Rules in `audit.mjs`

1. **Always-on Tier 1 files:**
   1. Root `AGENTS.md` (case-insensitive). Splits content into non-managed regions (outside `<!-- reporig:start -->` ... `<!-- reporig:end -->`) and the managed block when a valid fence exists; if unfenced, treats 100% of lines as non-managed.
   2. `CLAUDE.md` when it exists and `isBridgeOnly` is `false` (standalone or extra prose beyond `@AGENTS.md`).
   3. `.cursorrules` when present.
   4. `.github/copilot-instructions.md` when present.
   5. `.cursor/rules/*` files that lack scoping `globs:` frontmatter or explicitly set `alwaysApply: true` (files with non-empty `globs:` and `alwaysApply !== true` are classified under `tier2.scopedRuleFiles`).
2. **Non-managed section analysis (`tier1.agentsMd.sections`):**
   1. Parses `##` and `###` headings outside code fences in the non-managed region(s) of `AGENTS.md`, measuring each section's `lineCount`, fenced `codeBlockLines`, and `hasAsciiTree` (box-drawing characters `├──`, `└──`, `│   `).
   2. Marks `exceedsSectionLimit: true` when a non-managed section exceeds `25` lines, has `codeBlockLines > 12`, or contains an inline ASCII directory tree.
3. **Pointer extraction and unindexed doc discovery (`tier1.pointers`):**
   1. Extracts repo-relative file/directory references in `AGENTS.md` (outside fenced code blocks) from Markdown links `[text](target)` (ignoring `http://`, `https://`, `mailto:`, `file://`, and `#` anchors, stripping `#fragment` suffixes) and backticked path literals matching repo-like relative paths (`docs/...`, `.agents/references/...`, `<dir>/AGENTS.md`, or paths ending in `.md`, `.json`, `.mjs`, `.yml`, `.yaml` containing `/`) while ignoring globs (`*`), placeholders (`<...>`), CLI commands (spaces), and home paths (`~/`).
   2. Resolves each extracted path within `cwd` (rejecting `..` outside `cwd`); missing targets populate `brokenPointers` (`{ path, line }`).
   3. Discovers candidate Tier 2/3 docs on disk: non-managed `.agents/references/*.md`, nested `<subdir>/AGENTS.md` files (up to depth 4, skipping `IGNORED_SCAN_DIRS` plus `.worktrees` and `.superpowers`), and top-level/second-level Markdown guides under `docs/` (skipping individual dated files inside an already-referenced directory such as `docs/superpowers/specs/`, `docs/superpowers/plans/`, or `docs/solutions/` from `EveryInc/compound-engineering-plugin`). Any candidate not covered by a direct file pointer or an enclosing directory pointer in root `AGENTS.md` is reported in `unindexedDocs`.
   4. `hasContextMap` is `true` if `AGENTS.md` has a heading matching `/^#{2,3}\s+(context\s+map|documentation(?:\s+map|\s+index)?|references|where\s+to\s+look)\b/i` or resolves at least one pointer to `.agents/references/` or `docs/` outside the managed block.
4. **Findings and severity classification:**
   1. `missing-agents-md` (`high`, Tier 1): Root `AGENTS.md` is missing.
   2. `malformed-reporig-fence` (`high`, Tier 1): `AGENTS.md` has broken or duplicate `reporig` fence markers.
   3. `tier1-over-ceiling` (`high`, Tier 1): `alwaysOnTotalLines > 130` or `alwaysOnTotalBytes > 16000`.
   4. `monolithic-wiki-sections` (`high` if total lines > 100 else `medium`, Tier 1): One or more non-managed sections in `AGENTS.md` have `exceedsSectionLimit === true`, naming exact headings and line counts to extract to `.agents/references/<slug>.md` or `<subdir>/AGENTS.md`.
   5. `broken-context-pointers` (`high`, Tier 1): `brokenPointers.length > 0`.
   6. `fragmented-always-on-files` (`medium`, Tier 1): `otherAlwaysOnFiles.length > 0` (standalone `CLAUDE.md`, `.cursorrules`, always-on `.cursor/rules/*`, or `.github/copilot-instructions.md`).
   7. `agents-md-unfenced` (`medium`, Tier 1): `AGENTS.md` exists without a valid `reporig` fence.
   8. `tier1-over-target` (`low`, Tier 1): `alwaysOnTotalLines > 100` and `<= 130` with no `tier1-over-ceiling`.
   9. `missing-context-map` (`low` or `medium` when `unindexedDocs.length > 0`, Tier 1): Repo has unindexed Tier 2/3 docs (`unindexedDocs`) not routed from root `AGENTS.md`.
   10. `nested-agents-md-bloated` (`medium`, Tier 2): Any nested `<subdir>/AGENTS.md` exceeds `100` lines.
   11. `skill-metadata-bloat` (`medium` when `installedCount > 60` or `estimatedMetadataTokens > 4500`, `low` when `installedCount > 40` or `estimatedMetadataTokens > 3000`, Tier 1): Large numbers of installed `SKILL.md` frontmatters inflate always-on Tier 1 discovery tokens (`combinedAlwaysOnTokens`). Lists `unfilteredMultiSkillPacks` (configured packs in `.agents/reporig.json` with `installedDirs.length >= 6` and no `selectedSkills` filter, such as `samber/cc-skills-golang`, `EveryInc/compound-engineering-plugin`, `emilkowalski/skills`, or `trailofbits/skills#appsec`) and recommends narrowing active skills via PR #10's `selectedSkills` filter in `/reporig`.
   12. `oversized-skill-bodies` (`low`, Tier 2): Any installed `SKILL.md` in `.agents/skills/` or `.claude/skills/` exceeds `500` lines.
   13. `separate-claude-skills` (`low`, Tier 2): Unconsolidated skills exist in `.claude/skills/` separate from `.agents/skills/`.
5. **Rollup flags:**
   1. `needsProgressiveDisclosureMigration` is `true` when `AGENTS.md` exists (or `otherAlwaysOnFiles.length > 0`) and any of `malformed-reporig-fence`, `tier1-over-ceiling`, `monolithic-wiki-sections`, `broken-context-pointers`, `fragmented-always-on-files`, or `agents-md-unfenced` is present.
   2. `status` is `"needs-migration"` when `needsProgressiveDisclosureMigration` or `missing-agents-md` is present, `"needs-recommendations"` when any other finding is present, and `"healthy"` when `findings.length === 0`.

### 5.3 Slash Command Packaging: `skills/reporig-audit/SKILL.md` and Self-Vendoring

1. **`skills/reporig-audit/SKILL.md`:**
   1. Frontmatter:
      ```yaml
      ---
      name: reporig-audit
      description: Use when evaluating or auditing a repository's AGENTS.md, CLAUDE.md, references, and skills for three-tier progressive disclosure, token efficiency, and context bloat.
      ---
      ```
   2. Playbook steps:
      1. Resolve `<reporig-cli>`: check `<skill-dir>/../reporig/scripts/cli.mjs` first, then `<repo>/.agents/skills/reporig/scripts/cli.mjs`, falling back to `npx --yes reporig` only if neither local script exists. Always invoke local `cli.mjs` via `node`.
      2. Run `node <reporig-dir>/scripts/cli.mjs audit --cwd <repo>`.
      3. Read `AGENTS.md` and any flagged `otherAlwaysOnFiles` or `unindexedDocs` to classify content semantically:
         1. Stale commands or outdated architecture claims -> recommend updating in Tier 1 or removing.
         2. Linter/formatter minutiae or rules duplicating `reporig` managed workflow gates -> recommend removing from prose.
         3. Package-specific rules targeting one workspace subdirectory -> recommend moving to Tier 2 `<subdir>/AGENTS.md`.
         4. Deep architecture, API conventions, database/deployment runbooks, or schemas -> recommend extracting to Tier 3 `.agents/references/<slug>.md` (or linking an existing `docs/*` file in place) and replacing with a 1-line `## Context map` pointer in root `AGENTS.md`.
         5. High Tier 1 skill frontmatter count (`skill-metadata-bloat`) -> inspect `unfilteredMultiSkillPacks` and recommend narrowing irrelevant framework or platform sub-skills using PR #10's per-pack `selectedSkills` filter in `/reporig`.
      4. Present a concise **Three-Tier Context Scorecard** (Tier 1 always-on budget + token estimate, Tier 2 scoped rules/skills, Tier 3 references, prioritized findings, and concrete file-by-file migration plan).
      5. Keep `/reporig-audit` strictly **read-only**: never create, edit, or delete repository files during an audit run; conclude by offering to apply the recommended changes via `/reporig`.
2. **`/reporig audit` alias in `skills/reporig/SKILL.md`:**
   1. Add `/reporig audit` routing to **Step 0** of `skills/reporig/SKILL.md`: when the user passes `audit` (or asks `/reporig` solely to evaluate the existing setup and recommend improvements), run `node <skill-dir>/scripts/cli.mjs audit --cwd <repo>` and deliver the read-only scorecard and recommendations without entering Setup or Update mutation flows unless the user asks to apply them.
3. **Multi-skill self-vendoring and brownfield exclusion (`catalog.mjs`, `skills-manager.mjs`, `inspect.mjs`):**
   1. Export `SELF_SKILL_NAMES = ['reporig', 'reporig-audit']` from `catalog.mjs`.
   2. `vendorSelfSkillDirectory` copies `skills/reporig` to `.agents/skills/reporig` and, when sibling `../reporig-audit/SKILL.md` exists, also copies `skills/reporig-audit` to `.agents/skills/reporig-audit` (writing `.reporig-sha` in both). `cloneAndVendorSelfFromRemote` likewise vendors every first-party skill in `SELF_SKILL_NAMES` present under `selfCloneDir/skills/`.
   3. `syncClaudeSkillsBridge` includes both `'reporig'` and `'reporig-audit'` (when present in `.agents/skills/`) in `managedDirs`.
   4. Guard all `SELF_SKILL_NAMES` identically to `'reporig'` in `normalizeSkillFilterOption`, `normalizePruneList`, `matchesSkillFilter`, `collectManagedDirsFromPacks`, `syncSkillPacks` (`adoptableSet`, `claimedDirs`), `inspect.mjs` (`classifyBrownfieldSkills` and `inspectBrownfield` `hasFootprint`), and `cli.mjs` (`--adopt-skills`, `--migrate-claude-skills`, `--prune-skills` validation).
   5. Update `plugin.json` `suggestedPrompts`, `README.md`, and `tests/pack.test.mjs` (`requiredPaths`) to include `skills/reporig-audit/SKILL.md` and `skills/reporig/scripts/audit.mjs`.

### 5.4 Atomic Adaptation in `cli.mjs apply`, Setup Mode, and Update Mode

1. **New repeatable flags on `cli.mjs apply`:**
   1. `--write-reference <name>=<scratch-path>` (`type: 'string', multiple: true`):
      1. `<name>` must match `/^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/` and must not appear in `MANAGED_REFERENCE_FILES` or `LEGACY_MANAGED_REFERENCE_FILES`. Duplicate `<name>` entries in the same call fail validation.
      2. `<scratch-path>` must resolve to an existing file that is **not** `<cwd>/.agents/references/<name>` (enforcing the scratch-file invariant).
      3. Verified for symlink containment inside `<cwd>/.agents/references/`.
   2. `--write-scoped-agents <rel-dir>=<scratch-path>` (`type: 'string', multiple: true`):
      1. `<rel-dir>` must normalize to a non-empty relative path inside `<cwd>` (no leading `/`, `.` or `..` segments, backslashes, or reserved top-level dirs `.git`, `.agents`, `.claude`, `node_modules`, `.worktrees`, `.superpowers`), must resolve to an existing directory inside `realpath(cwd)` with no escaping parent symlinks, and duplicate `<rel-dir>` entries fail validation.
      2. `<scratch-path>` must resolve to an existing file that is **not** `<cwd>/<rel-dir>/AGENTS.md` and must not contain `<!-- reporig:start -->` or `<!-- reporig:end -->`.
   3. **Dry-run, apply, pointer validation, and rollback:**
      1. On `--dry-run`: zero files are written; JSON output includes `referencesWouldWriteCustom: string[]` (sorted `<name>` list) and `scopedAgentsWouldWrite: string[]` (sorted `<rel-dir>/AGENTS.md` list).
      2. On real `apply`: `capturePreApplySnapshot` records prior content/existence of each targeted `.agents/references/<name>` and `<rel-dir>/AGENTS.md` (and whether `.agents/references` existed beforehand); `apply` writes them before `syncSkillPacks`, includes `referencesWrittenCustom` and `scopedAgentsWritten` in JSON output, and `restorePreApplySnapshot` restores or deletes them byte-for-byte if `syncSkillPacks` fails.
      3. On greenfield `apply` when `existingAgentsMd === null` and `nonManagedHeader === null`, `cli.mjs` computes initial `contextPointers` from existing repo docs (`docs/*.md`), nested `<subdir>/AGENTS.md` files (including staged `--write-scoped-agents`), and custom references (`.agents/references/*.md` including staged `--write-reference`) so freshly scaffolded `AGENTS.md` routes to them automatically.
      4. Both `--dry-run` and real `apply` check local pointers in the resulting `AGENTS.md` against `<cwd>` plus staged managed/custom references and staged scoped `AGENTS.md` paths (minus `--remove-legacy-files`), appending actionable broken-pointer warnings to `warnings` if any pointer in `AGENTS.md` fails to resolve.
2. **Setup Mode (`skills/reporig/SKILL.md`):**
   1. In **Brownfield Inventory**, run `node <skill-dir>/scripts/cli.mjs audit --cwd <repo>` after `inspect` whenever `brownfield.hasFootprint` is `true` (or on `/reporig reset` with existing files) to inventory Tier 1 budget, bloated wiki sections, broken pointers, and unindexed docs alongside existing instruction files and skills.
   2. In **Stage 4 Step 4 (Brownfield Reconciliation)**, upgrade **Option 1 (Recommended)** to full **Three-Tier Progressive Disclosure Adaptation**:
      1. Update stale commands/paths and retain concise Tier 1 repo facts (`## This project`, `## Context map`, `## Repo boundaries`) in scratch `<header-md>`,
      2. Deduplicate rules covered by the managed `reporig` fence,
      3. Extract monolithic inline wiki/runbook sections (`> 25` lines, deep schemas/examples, ASCII file trees) into scratch reference files passed via `--write-reference <slug>.md=<scratch-ref>` (linking existing `docs/*` guides in place rather than duplicating them, and using `--write-scoped-agents <subdir>=<scratch-scoped>` when rules apply strictly to one existing package subdirectory), replacing them with 1-line `## Context map` pointers in `<header-md>`,
      4. Preview all writes and removals via `cli.mjs apply ... --dry-run` before running `apply`, then delete all temporary scratch files.
   3. Preserve headless safety: in non-interactive runs without explicit reconciliation instructions from the caller, leave existing `AGENTS.md` and `CLAUDE.md` prose verbatim.
3. **Update Mode (`upgrades.mjs` + `skills/reporig/SKILL.md`):**
   1. In `upgrades.mjs`:
      1. Add live hygiene detector `hygiene:progressive-disclosure` in `detectLiveSignals({ cwd, config, inspection })`: when `cwd` is provided and `auditRepo(cwd).needsProgressiveDisclosureMigration` is `true`, emit a `kind: "veto"`, `category: "hygiene"` item (`changesConfig: false`, `requiresApply: true`, `requiresSkillSync: false`, `trackInEvaluated: true`) whose `rationale` cites the triggered audit finding IDs and line/budget counts and whose `recommendedAction` recommends adapting `AGENTS.md` to Three-Tier Progressive Disclosure (extracting deep sections to `.agents/references/` with `## Context map` pointers).
      2. In `collectBaselineEvaluatedIds(cwd, inspection)`, include `'hygiene:progressive-disclosure'` when `cwd && auditRepo(cwd).needsProgressiveDisclosureMigration === true` (matching `hygiene:eslint-ignore`), so declining adaptation during Setup Mode or vetoing it during Update Mode records `'hygiene:progressive-disclosure'` in `evaluatedUpgrades` and prevents repeat nagging, whereas a clean repository that later accumulates monolithic `AGENTS.md` bloat will surface the recommendation once.
   2. In `skills/reporig/SKILL.md` **Update Mode Step 2 & Step 3**:
      1. When `hygiene:progressive-disclosure` appears in `vetoItems` and is accepted by the user (or when the user manually requests `AGENTS.md` cleanup in Step 3), run `node <skill-dir>/scripts/cli.mjs audit --cwd <repo>`, read `AGENTS.md` (and any unbridged `CLAUDE.md` or legacy files), synthesize the updated Tier 1 `<header-md>` (incorporating new `## Context map` pointers, updated repo facts, and deduplicated workflow rules) plus any scratch `--write-reference` / `--write-scoped-agents` files, preview with `cli.mjs apply --cwd <repo> --config <draft-json> --non-managed-header <header-md> [--write-reference ...] [--write-scoped-agents ...] --dry-run` for user confirmation, and apply.

## 6. Builder Calls (For Review)

1. **Tier 1 ceilings (`100` target / `130` ceiling / `85` managed / `16,000` bytes):** Tightened from `160` / `110` / `20,000` to align with the ~100-line `AGENTS.md` map standard from OpenAI Harness Engineering and HumanLayer's ~150-instruction compliance threshold while still comfortably accommodating worst-case maximal managed configurations (~52 managed lines).
2. **Extracted references default to `.agents/references/<slug>.md` (not `docs/`):** Linking existing `docs/*` files in place while writing newly extracted agent reference topics to `.agents/references/<slug>.md` avoids accidentally publishing internal agent notes onto VitePress/Mintlify/Docusaurus documentation sites rooted at `docs/`.
3. **Single-sourced CLI engine across `reporig` and `reporig-audit`:** `skills/reporig-audit/SKILL.md` resolves `../reporig/scripts/cli.mjs` (with `.agents/skills/reporig/scripts/cli.mjs` and `npx --yes reporig` fallbacks) so zero JS files are duplicated across skill directories.
4. **Veto-persistent `hygiene:progressive-disclosure` live signal:** Modeling Update Mode progressive disclosure detection after `hygiene:eslint-ignore` ensures existing bloated repos get prompted to migrate on `/reporig` update, setup-time declines and update-time vetoes are respected via `evaluatedUpgrades`, and clean repos that later grow bloated get caught automatically.

## 7. What Is Left to the Builder

1. Exact Markdown link and backtick path regexes in `audit.mjs` for high-precision pointer extraction without false positives on shell commands, globs, or code examples.
2. Exact test organization across `tests/audit.test.mjs`, `tests/render-agents-md.test.mjs`, `tests/inspect.test.mjs`, `tests/skills-manager.test.mjs`, `tests/upgrades.test.mjs`, `tests/cli-e2e.test.mjs`, `tests/pack.test.mjs`, and `tests/skill-compliance.test.mjs`.
