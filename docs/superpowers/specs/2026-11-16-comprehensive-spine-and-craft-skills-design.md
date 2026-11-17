# Comprehensive Spine, Craft, and Verification Skills Catalog Design (`TJ-1962`)

## Intent and Why

`reporig` rigs software repositories with deterministic `AGENTS.md` rules and vendored `SKILL.md` packs across coding harnesses. Prior to this change, `CURATED_SPINES` had three entries (with upstream path drift in `mattpocock/skills`), `CURATED_SKILLS` had only two frontend/web entries (`pbakaus/impeccable` and `timothyjordan/a14y`), and `cli.mjs preset` left backend, CLI, security, E2E testing, documentation, database, and language stacks with zero default craft or verification packs.

This project expands `CURATED_SPINES` and `CURATED_SKILLS` to current, critically acclaimed industry standards backed by `skills.sh` adoption and GitHub community traction, enforces strict vendor neutrality (stripping paid cloud/deployment skills while keeping open-technology subsets in a stack-gated secondary tier), adds per-pack `selectedSkills` line-item filtering so users can cherry-pick individual skills (such as `grill-me` alone from `mattpocock/skills` or portable Markdown skills from `garrytan/gstack`), and upgrades default pre-selected packs so repositories receive a comprehensive, non-overlapping baseline out of the box.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Expand `CURATED_SPINES` to 5 industry-standard lifecycle spines: `obra/superpowers` (recommended default), `mattpocock/skills` (updated for `skills/productivity/` and `skills/engineering/` upstream layout), `addyosmani/agent-skills`, `EveryInc/compound-engineering-plugin`, and `garrytan/gstack` (explicitly scoped and labeled as a portable Markdown-only subset).
  2. Add first-class per-pack line-item skill selection (`selectedSkills?: string[]` in `skills.packs[]`) so users can select a spine or multi-skill craft pack and uncheck individual skills, while still prompting the 4-stage conflict question on any lifecycle stage where 2 or more selected spines have checked skills (and auto-assigning uncontested stages).
  3. Expand `CURATED_SKILLS` into a two-tier catalog (`tier: 1 | 2`) with surgical `includePaths` and `excludePaths` filters that exclude commercial cloud deployment/auth funnels and non-OSI folders while retaining `timothyjordan/a14y` for web agent readability.
  4. Detect deterministic stack signals (`hasReact`, `hasReactNative`, `hasPostgres`, `hasSwift`, plus `languages` helpers for Python, Go, and Rust) in `inspect.mjs`, pre-select orthogonal best-in-lane packs in `cli.mjs preset`, and surface both PostgreSQL options (`supabase/agent-skills#postgres-best-practices` and `microsoft/postgres-skills#postgresql-best-practices`) when `hasPostgres` is `true`.
  5. Extend `discoverSkillsInClone` in `skills-manager.mjs` to support `plugins/**/skills/**/SKILL.md`, `plugin/**/skills/**/SKILL.md`, and top-level `<skill>/SKILL.md` directories, and deduplicate `git clone` and `git ls-remote` operations by `pack.url` when multiple `#subpack` entries share an upstream repository.
  6. Surface newly added default-ON packs cleanly in Update Mode (`upgrades.mjs`) via `signal:curated-skill:<source>` veto items and a `signal:postgres-craft` questionnaire item when `hasPostgres` is `true` and no Postgres pack is installed.
- **Non-Goals:**
  1. Integrating AI model/SDK provider selectors (deferred to `aistacks`).
  2. Supporting CLI-scaffolded spec frameworks (`github/spec-kit`, `Fission-AI/OpenSpec`, `gsd-build/get-shit-done`) that require interactive CLI state generation outside `.agents/skills/`.
  3. Modifying protected `skills/reporig/scripts/templates/` files.
- **Anti-Goals:**
  1. Including paid-stack or vendor-deployment funnels (`deploy-to-vercel`, `vercel-cli-with-tokens`, `vercel-optimize`, `cloudflare/skills`, `supabase` BaaS SDK, `expo` EAS cloud, `stripe/ai`, Azure cloud packs) in curated tiers; those remain custom `<owner>/<repo>` write-ins.
  2. Vendoring non-OSI "source-available" folders (`docx`, `pdf`, `pptx`, `xlsx` in `anthropics/skills`), author library promotions (`golang-samber-*` in `samber/cc-skills-golang`), or test fixture `SKILL.md` files (`test/fixtures/**`, `tests/fixtures/**`).
  3. Vendoring thin CLI-wrapper stubs (`vercel-labs/agent-browser`, `microsoft/playwright-cli`) that fail when collaborators lack globally installed third-party binaries.
  4. Duplicating network clones when two `#subpack` entries point to the same git URL.

## Constraints

- **Runtime and dependencies:** Node.js 20+ native ESM (`"type": "module"`) and `git` CLI with zero external npm runtime dependencies.
- **Backward compatibility:** `schemaVersion` remains `1`. Existing `.agents/reporig.json` files and `~/.config/reporig/profiles.json` profiles without `selectedSkills` or `#subpack` sources remain 100% valid.
- **Managed `AGENTS.md` budget:** Rendered managed blocks must remain deterministic and within `<= 110` lines even when 8 or more craft and verification packs are installed.
- **Prose and secret hygiene:** Zero em dashes (`\u2014`), zero spaced hyphens (`/\x20--?\x20/`), and zero secret tokens across all scripts, docs, skills, specs, plans, and tests.
- **Protected paths:** Do not modify `skills/reporig/scripts/templates/`.

## Approaches Considered

1. **Approach A (Selected): First-class `selectedSkills` + `#subpack` catalog keys + URL-deduplicated cloning.**
   1. *How it works:* Adds optional `selectedSkills: string[]` on `skills.packs[]`, models distinct domains inside shared monorepos via `owner/repo#subpack` keys in `CURATED_SKILLS`, computes stage conflicts from active checked spine skills, expands `discoverSkillsInClone` for plugin and top-level `<skill>/SKILL.md` layouts, and deduplicates `git clone` and `git ls-remote` calls by `pack.url`.
   2. *Trade-off:* Slightly larger schema, profile, and skill-manager update upfront, in exchange for resilient skill selection that survives upstream directory reorganizations, independent toggling of sub-packs (`#writing-guidelines` vs. `#react-web`, `#appsec` vs. `#modern-python`), and zero redundant git clones.
2. **Approach B (Rejected): Glob-only filtering via existing `includePaths` without `selectedSkills` or `#subpack` keys.**
   1. *Why rejected:* Saved `includePaths` globs break silently if an upstream repository moves a skill folder (as `mattpocock/skills` did when moving `grill-me` into `skills/productivity/`), and sharing one `owner/repo` key forces error-prone manual glob merging when Tier 1 and Tier 2 packs come from the same repository.

## Decisions Confirmed by User

1. **Lifecycle spines (`CURATED_SPINES`):** Keep `obra/superpowers`, `mattpocock/skills` (fixing upstream path drift), and `addyosmani/agent-skills`; add `EveryInc/compound-engineering-plugin` and `garrytan/gstack` (filtered to its portable Markdown-only subset with an explicit callout); and support per-skill line-item selection on spines and multi-skill packs.
2. **Cherry-picked spine stage conflicts:** Even when a user cherry-picks individual skills from a spine, still ask the stage conflict question for any lifecycle stage where 2 or more selected spines have checked skills, while auto-assigning uncontested stages.
3. **Retain `timothyjordan/a14y`:** Keep `timothyjordan/a14y` in Tier 1 (`defaultWhen: "hasWebSurface"`) for web agent readability (`llms.txt`, semantic HTML, markdown mirrors).
4. **Vendor neutrality and two-tier structure:** Exclude commercial platform/deployment packs to custom write-ins; isolate open-technology subsets from vendor labs (`vercel-labs/agent-skills`, `supabase/agent-skills`, `microsoft/postgres-skills`) in Tier 2 with deployment/cloud folders stripped; and defer AI SDK/model selection to `aistacks`.
5. **PostgreSQL choice:** When PostgreSQL is detected (`hasPostgres: true`), give the user the choice between `supabase/agent-skills#postgres-best-practices` (pre-selected recommended default in `preset` and `upgrades`) and `microsoft/postgres-skills#postgresql-best-practices` (or `none`).
6. **Expanded pre-selected defaults (`[x]` Default ON):** Pre-select orthogonal best-in-lane packs matching repository signals, including `cloudflare/security-audit-skill`, `trailofbits/skills#appsec`, `blader/humanizer`, and `vercel-labs/agent-skills#writing-guidelines` on all repos; `pbakaus/impeccable` and `emilkowalski/skills` when `hasFrontendUi` is `true` (keeping `anthropics/skills#frontend-design` as an opt-in `[ ]` alternative); `addyosmani/web-quality-skills` and `timothyjordan/a14y` when `hasWebSurface` is `true`; `currents-dev/playwright-best-practices-skill` when `hasPlaywright` is `true`; and the matching language/framework Tier 2 pack (`#react-web`, `#postgres-best-practices`, `#modern-python`, `samber/cc-skills-golang`, `morganlinton/BeautifulRust`, `callstackincubator/agent-skills`, `AvdLee/SwiftUI-Agent-Skill`) when detected.
7. **Selected architecture:** Approach A.

## Detailed Technical Specification

### 1. Catalog Definitions (`skills/reporig/scripts/catalog.mjs`)

#### 1.1 `CURATED_SPINES` (5 Spines)

Every entry in `CURATED_SPINES` includes `source`, `url`, `label`, `description`, `recommended`, `callout` (`string | null`), `includePaths`, `excludePaths`, and `stageSkills` (`discoverySpec`, `taskBreakdown`, `implementation`, `codeReview`, `utility`). Export helper `getSpineSelectableSkills(source)` returning the ordered flat list of `{ name, stage }` across `SPINE_STAGES` and `utility`.

1. **`obra/superpowers`** (`recommended: true`, `callout: null`, `includePaths: []`, `excludePaths: []`):
   1. Unchanged 14 skills across `discoverySpec`, `taskBreakdown`, `implementation`, `codeReview`, and `utility`.
2. **`mattpocock/skills`** (`recommended: false`, `callout: null`):
   1. `includePaths`: `['skills/engineering/**', 'skills/productivity/grill-me/**', 'skills/productivity/grilling/**', 'skills/productivity/handoff/**', 'skills/productivity/to-questionnaire/**', 'skills/productivity/writing-for-agents/**']`.
   2. `excludePaths`: `[]`.
   3. `stageSkills.discoverySpec`: `['grill-me', 'grill-with-docs', 'grilling', 'to-spec', 'improve-codebase-architecture', 'codebase-design', 'domain-modeling', 'prototype', 'research']`.
   4. `stageSkills.taskBreakdown`: `['to-tickets', 'triage']`.
   5. `stageSkills.implementation`: `['implement', 'implement-spec', 'tdd']`.
   6. `stageSkills.codeReview`: `['code-review', 'pr']`.
   7. `stageSkills.utility`: `['diagnosing-bugs', 'handoff', 'to-questionnaire', 'writing-for-agents', 'retro', 'wayfinder', 'wizard', 'ask-matt', 'setup-matt-pocock-skills']`.
3. **`addyosmani/agent-skills`** (`recommended: false`, `callout: null`, `includePaths: []`, `excludePaths: []`):
   1. Unchanged stage mapping across all 20 skills.
4. **`EveryInc/compound-engineering-plugin`** (`recommended: false`, `callout: null`):
   1. `label`: `'Compound Engineering (EveryInc/compound-engineering-plugin)'`.
   2. `description`: `'Brainstorm, plan, work, review, and capture institutional learnings in docs/solutions/.'`.
   3. `includePaths`: `['skills/**']`.
   4. `excludePaths`: `['skills/ce-riffrec-feedback-analysis/**']`.
   5. `stageSkills.discoverySpec`: `['ce-brainstorm', 'ce-ideate', 'ce-strategy', 'ce-prototype']`.
   6. `stageSkills.taskBreakdown`: `['ce-plan']`.
   7. `stageSkills.implementation`: `['ce-work', 'ce-worktree', 'lfg']`.
   8. `stageSkills.codeReview`: `['ce-code-review', 'ce-simplify-code', 'ce-proof', 'ce-noslop', 'ce-polish', 'ce-compound', 'ce-compound-refresh']`.
   9. `stageSkills.utility`: `['ce-debug', 'ce-doc-review', 'ce-bakeoff', 'ce-explain', 'ce-handoff', 'ce-commit', 'ce-commit-push-pr', 'ce-babysit-pr', 'ce-resolve-pr-feedback', 'ce-retro', 'ce-help', 'ce-setup', 'ce-dogfood', 'ce-optimize', 'ce-pov', 'ce-product-pulse', 'ce-promote', 'ce-retune', 'ce-sweep', 'ce-test-browser', 'ce-test-xcode', 'wtf']`.
5. **`garrytan/gstack`** (`recommended: false`):
   1. `label`: `'gstack Portable Markdown Subset (garrytan/gstack)'`.
   2. `description`: `'Founder scope review, engineering architecture review, staff diff review, and retrospectives.'`.
   3. `callout`: `'Filtered to portable Markdown-only skills; excludes Bun and compiled browser-binary skills (browse, qa, setup, ship).'`.
   4. `includePaths`: `['office-hours/**', 'spec/**', 'plan-ceo-review/**', 'plan-eng-review/**', 'plan-design-review/**', 'plan-devex-review/**', 'autoplan/**', 'review/**', 'devex-review/**', 'test-audit/**', 'cso/**', 'document-release/**', 'retro/**']`.
   5. `excludePaths`: `[]`.
   6. `stageSkills.discoverySpec`: `['office-hours', 'spec', 'plan-ceo-review']`.
   7. `stageSkills.taskBreakdown`: `['plan-eng-review', 'plan-design-review', 'plan-devex-review', 'autoplan']`.
   8. `stageSkills.implementation`: `[]`.
   9. `stageSkills.codeReview`: `['review', 'devex-review', 'test-audit', 'cso']`.
   10. `stageSkills.utility`: `['document-release', 'retro']`.

#### 1.2 `CURATED_SKILLS` (Tier 1 and Tier 2)

Every entry in `CURATED_SKILLS` includes:
- `source`: canonical pack key (`owner/repo` or `owner/repo#subpack`)
- `url`: git clone URL (`https://github.com/<owner>/<repo>.git`)
- `label`: human-readable title
- `kind`: `'craft' | 'verification'`
- `tier`: `1 | 2`
- `suggestWhen`: condition token determining when Stage 1 surfaces the pack (`'always'`, `'hasFrontendUi'`, `'hasWebSurface'`, `'hasPlaywrightOrWeb'`, `'hasReact'`, `'hasPostgres'`, `'hasPython'`, `'hasGo'`, `'hasRust'`, `'hasReactNative'`, `'hasSwift'`)
- `defaultWhen`: condition token determining when `cli.mjs preset` pre-selects the pack and `upgrades.mjs` emits a live signal (`'always'`, `'hasFrontendUi'`, `'hasWebSurface'`, `'hasPlaywright'`, `'hasReact'`, `'hasPostgres'`, `'hasPython'`, `'hasGo'`, `'hasRust'`, `'hasReactNative'`, `'hasSwift'`, or `null` for opt-in alternatives)
- `choiceGroup`: `'postgres' | null` (groups mutually alternative PostgreSQL packs)
- `includePaths`: string array of safe relative globs
- `excludePaths`: string array of safe relative globs
- `skillNames`: string array of discovered skill directory slugs (enables line-item `selectedSkills` UI and brownfield skill attribution)
- `description`: concise neutral 1-sentence summary

Exact `CURATED_SKILLS` entries:

| `source` | `tier` | `kind` | `suggestWhen` | `defaultWhen` | `includePaths` / `excludePaths` | `skillNames` |
|---|---|---|---|---|---|---|
| `cloudflare/security-audit-skill` | `1` | `verification` | `'always'` | `'always'` | `include: ['skills/security-audit/**']` | `['security-audit']` |
| `trailofbits/skills#appsec` | `1` | `verification` | `'always'` | `'always'` | `include: ['plugins/differential-review/skills/**', 'plugins/sharp-edges/skills/**', 'plugins/property-based-testing/skills/**', 'plugins/supply-chain-risk-auditor/skills/**', 'plugins/spec-to-code-compliance/skills/**', 'plugins/fp-check/skills/**', 'plugins/static-analysis/skills/**']` | `['codeql', 'differential-review', 'fp-check', 'property-based-testing', 'sarif-parsing', 'semgrep', 'sharp-edges', 'spec-to-code-compliance', 'supply-chain-risk-auditor']` |
| `blader/humanizer` | `1` | `craft` | `'always'` | `'always'` | `include: []` | `['humanizer']` |
| `pbakaus/impeccable` | `1` | `craft` | `'hasFrontendUi'` | `'hasFrontendUi'` | `include: ['.agents/skills/impeccable/**', '.claude/skills/impeccable/**', 'skills/impeccable/**', 'SKILL.md']` | `['impeccable']` |
| `emilkowalski/skills` | `1` | `craft` | `'hasFrontendUi'` | `'hasFrontendUi'` | `include: ['skills/**']`, `exclude: ['skills/ask-emil/**', 'skills/ask-sonner/**']` | `['animate', 'animate-expo', 'animation-performance', 'animation-vocabulary', 'apple-design', 'break-ui', 'choreograph', 'emil-design-eng', 'find-animation-opportunities', 'gestures', 'improve-animations', 'learn-taste', 'mobile-native', 'pick-ui-library', 'prototype', 'remove-animations', 'review-animations', 'write-swift']` |
| `anthropics/skills#frontend-design` | `1` | `craft` | `'hasFrontendUi'` | `null` | `include: ['skills/frontend-design/**']` | `['frontend-design']` |
| `addyosmani/web-quality-skills` | `1` | `verification` | `'hasWebSurface'` | `'hasWebSurface'` | `include: ['skills/**']` | `['accessibility', 'best-practices', 'core-web-vitals', 'performance', 'seo', 'web-quality-audit']` |
| `timothyjordan/a14y` | `1` | `craft` | `'hasWebSurface'` | `'hasWebSurface'` | `include: []` | `['a14y']` |
| `currents-dev/playwright-best-practices-skill` | `1` | `verification` | `'hasPlaywrightOrWeb'` | `'hasPlaywright'` | `include: ['playwright-best-practices/**']` | `['playwright-best-practices']` |
| `vercel-labs/agent-skills#writing-guidelines` | `2` | `craft` | `'always'` | `'always'` | `include: ['skills/writing-guidelines/**']` | `['writing-guidelines']` |
| `vercel-labs/agent-skills#react-web` | `2` | `craft` | `'hasReact'` | `'hasReact'` | `include: ['skills/react-best-practices/**', 'skills/composition-patterns/**', 'skills/react-view-transitions/**', 'skills/web-design-guidelines/**']` | `['composition-patterns', 'react-best-practices', 'react-view-transitions', 'web-design-guidelines']` |
| `supabase/agent-skills#postgres-best-practices` | `2` | `craft` | `'hasPostgres'` | `'hasPostgres'` (`choiceGroup: 'postgres'`) | `include: ['skills/supabase-postgres-best-practices/**']` | `['supabase-postgres-best-practices']` |
| `microsoft/postgres-skills#postgresql-best-practices` | `2` | `craft` | `'hasPostgres'` | `null` (`choiceGroup: 'postgres'`) | `include: ['plugin/skills/postgresql-best-practices/**']` | `['postgresql-best-practices']` |
| `trailofbits/skills#modern-python` | `2` | `craft` | `'hasPython'` | `'hasPython'` | `include: ['plugins/modern-python/skills/**']` | `['modern-python']` |
| `samber/cc-skills-golang` | `2` | `craft` | `'hasGo'` | `'hasGo'` | `include: ['skills/**']`, `exclude: ['skills/golang-samber-*/**']` | 39 standard `golang-*` skills (`golang-benchmark` through `golang-uber-fx`, excluding `golang-samber-*`) |
| `morganlinton/BeautifulRust` | `2` | `craft` | `'hasRust'` | `'hasRust'` | `include: ['skills/**']` | `['rust-best-practices', 'rust-port', 'rust-review']` |
| `callstackincubator/agent-skills` | `2` | `craft` | `'hasReactNative'` | `'hasReactNative'` | `include: ['skills/react-native-best-practices/**', 'skills/react-navigation/**', 'skills/upgrading-react-native/**', 'skills/react-native-brownfield-migration/**', 'skills/assess-react-native-migration/**', 'skills/create-react-native-library/**', 'skills/react-native-tv-best-practices/**']` | `['assess-react-native-migration', 'create-react-native-library', 'react-native-best-practices', 'react-native-brownfield-migration', 'react-native-tv-best-practices', 'react-navigation', 'upgrading-react-native']` |
| `AvdLee/SwiftUI-Agent-Skill` | `2` | `craft` | `'hasSwift'` | `'hasSwift'` | `include: ['skills/swiftui-expert-skill/**']` | `['swiftui-expert-skill']` |

Export deterministic helper `matchesCatalogCondition(condition, inspection)` in `catalog.mjs` so `cli.mjs`, `inspect.mjs`, and `upgrades.mjs` evaluate every `suggestWhen` and `defaultWhen` token identically:
- `'always'` -> `true`
- `null` / `undefined` -> `false`
- `'hasFrontendUi'` -> `Boolean(inspection?.hasFrontendUi)`
- `'hasWebSurface'` -> `Boolean(inspection?.hasWebSurface)`
- `'hasPlaywright'` -> `Boolean(inspection?.hasPlaywright)`
- `'hasPlaywrightOrWeb'` -> `Boolean(inspection?.hasPlaywright || inspection?.hasWebSurface)`
- `'hasReact'` -> `Boolean(inspection?.stackSignals?.hasReact ?? inspection?.hasReact)`
- `'hasPostgres'` -> `Boolean(inspection?.stackSignals?.hasPostgres ?? inspection?.hasPostgres)`
- `'hasReactNative'` -> `Boolean(inspection?.stackSignals?.hasReactNative ?? inspection?.hasReactNative)`
- `'hasSwift'` -> `Boolean(inspection?.stackSignals?.hasSwift ?? inspection?.hasSwift)`
- `'hasPython'` -> `Array.isArray(inspection?.languages) && inspection.languages.includes('python')`
- `'hasGo'` -> `Array.isArray(inspection?.languages) && inspection.languages.includes('go')`
- `'hasRust'` -> `Array.isArray(inspection?.languages) && inspection.languages.includes('rust')`

### 2. Schema, Stage Conflict Resolution, and Profiles (`schema.mjs`, `catalog.mjs`, `profiles.mjs`, `render-agents-md.mjs`, `render-references.mjs`)

1. **`selectedSkills` on `skills.packs[]` (`schema.mjs`):**
   1. Optional array of safe kebab-case skill names (`SAFE_SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/`).
   2. When `pack.selectedSkills` is omitted or `undefined`, it is omitted on normalized output (meaning all skills passing the pack's `includePaths` and `excludePaths` are active).
   3. When provided, `validateConfig` requires a non-empty array of valid `SAFE_SKILL_NAME_RE` strings (rejecting `[]`, non-arrays, or unsafe/uppercase path strings with `"skills.packs[i].selectedSkills must be a non-empty array of lowercase kebab-case skill names."`), deduplicates entries, and sorts them lexicographically.
2. **Stage conflict helper (`computeSpineStageConflicts(packs)` in `catalog.mjs`):**
   1. Given `skills.packs`, filters `kind === 'spine'` packs.
   2. For each curated spine, determines its active skills (`pack.selectedSkills` intersected with `stageSkills[stage]` when `selectedSkills` is present, else full `stageSkills[stage]`). For custom `<owner>/<repo>` write-in spines not in `CURATED_SPINES`, treats the custom spine as potentially active across all 4 `SPINE_STAGES`.
   3. For each stage in `SPINE_STAGES`, collects `owners` (selected spine sources with at least 1 active skill in `stage`).
   4. When `owners.length >= 2`, marks `stage` in `conflictingStages`, defaulting `suggestedPrecedence[stage]` to `'obra/superpowers'` when present in `owners`, else `owners[0]`.
   5. When `owners.length === 1`, marks `stage` in `autoAssignedStages[stage] = owners[0]` and sets `suggestedPrecedence[stage] = owners[0]`.
   6. When `owners.length === 0`, falls back `suggestedPrecedence[stage]` to `'obra/superpowers'` when selected, else `spinePacks[0].source`.
   7. `schema.mjs` continues requiring all 4 keys in `skills.spinePrecedence` whenever 2 or more `kind: "spine"` packs are selected, preserving full backward compatibility with `render-agents-md.mjs` and `render-references.mjs`.
3. **Filtered stage skill rendering (`render-agents-md.mjs`, `render-references.mjs`):**
   1. When rendering `formatSpineStageSummary` in `AGENTS.md` and the stage table in `.agents/references/spine-precedence.md`, look up the winning spine pack in `cfg.skills.packs`; if `Array.isArray(winningPack.selectedSkills)`, filter `curatedOwner.stageSkills[stage]` by `winningPack.selectedSkills` so unchecked skills are never listed as active stage skills.
4. **Saved preference profiles (`profiles.mjs`):**
   1. `stripPackRuntimeFields` preserves `selectedSkills` alongside `includePaths` and `excludePaths` so named profiles persist line-item selections cleanly.

### 3. Stack Detection and Brownfield Attribution (`skills/reporig/scripts/inspect.mjs`)

1. **Detected stack signals (`stackSignals`):**
   1. Add `stackSignals: { hasReact, hasReactNative, hasPostgres, hasSwift }` to `inspectRepo(cwd)` output (and update `EXPECTED_TOP_KEYS` in `tests/inspect.test.mjs`).
   2. `hasReact`: `jsDeps` contains `'react'`, `'react-dom'`, `'next'`, `'@remix-run/react'`, or `'react-router'`, and `(!hasReactNative || jsDeps.has('react-dom') || jsDeps.has('next'))`.
   3. `hasReactNative`: `jsDeps` contains `'react-native'` or `'expo'`.
   4. `hasPostgres`: `jsDeps` contains `'pg'`, `'postgres'`, `'@neondatabase/serverless'`, `'@vercel/postgres'`, `'kysely'`, `'typeorm'`, `'@mikro-orm/postgresql'`, `'drizzle-orm'`, or `'@supabase/supabase-js'`; or `pyprojectText` / root `requirements*.txt` mentions `psycopg`, `psycopg2`, `asyncpg`, or `sqlmodel`; or `cargoText` mentions `sqlx`, `tokio-postgres`, or `diesel` with `postgres`; or `goModText` mentions `jackc/pgx` or `lib/pq`; or `prisma/schema.prisma` contains `provider = "postgresql"`, `supabase/config.toml` exists, or root `docker-compose.yml` / `docker-compose.yaml` / `compose.yml` / `compose.yaml` references `postgres`.
   5. `hasSwift`: `rootEntries.has('Package.swift')`, `extensions.has('.swift')`, or a root `.xcodeproj` / `.xcworkspace` container exists.
2. **Brownfield recognition for `#subpack` and multi-skill craft packs:**
   1. Build `CURATED_SKILL_BY_NAME` from `CURATED_SKILLS` `skillNames` (mapping unambiguous skill names to their curated pack).
   2. In `resolvePackMetaFromLock`, match exact `CURATED_SKILLS[source]`, or when a `skills-lock.json` entry has `source` matching the base `<owner>/<repo>` of a `#subpack` (for example `source: "vercel-labs/agent-skills"` with `entry.name: "writing-guidelines"`), resolve to the specific `#subpack` whose `skillNames` contains `entry.name`.

### 4. Multi-Layout Skill Discovery, `selectedSkills`, and Clone Deduplication (`skills/reporig/scripts/skills-manager.mjs`)

1. **Expanded `SKIPPED_DISCOVERY_DIRS`:**
   1. Add `'test'`, `'fixtures'`, and `'vendored'` to `SKIPPED_DISCOVERY_DIRS` so upstream test fixtures (`trailofbits/skills`, `EveryInc/compound-engineering-plugin`, `garrytan/gstack`) and nested vendored folders (`callstackincubator/agent-skills`) are never discovered as publishable skills.
2. **Expanded `discoverSkillsInClone(cloneDir, options)` priority chain:**
   1. **Priority 1 (`skills/**/SKILL.md`):** Unchanged.
   2. **Priority 2 (`plugins/**/skills/**/SKILL.md` and `plugin/**/skills/**/SKILL.md`):** Walk `plugins/` and `plugin/` if present; if matching skills are found, return them sorted deterministically.
   3. **Priority 3 (Root `SKILL.md` vs. top-level `<skill>/SKILL.md` subdirectories):** If root `SKILL.md` exists and `passesPathFilters('.', 'SKILL.md', includeMatchers, excludeMatchers)` is `true`, return the root skill (`blader/humanizer`). Otherwise, scan direct 1-level child directories `<cloneDir>/<dir>/SKILL.md` (skipping `.` dirs, `SKIPPED_DISCOVERY_DIRS`, `skills`, `plugins`, `plugin`, and `template`) and return any matching `<dir>` skills (`currents-dev/playwright-best-practices-skill`, `garrytan/gstack`).
   4. **Priority 4 (`.agents/skills/**/SKILL.md` and `.claude/skills/**/SKILL.md`):** Unchanged (`pbakaus/impeccable`).
3. **Applying `selectedSkills` in `discoverAndFilterPackSkills` and `collectKnownCatalogSkillsForPacks`:**
   1. `discoverAndFilterPackSkills` continues applying `pack.includePaths ?? curatedEntry?.includePaths ?? []` and `pack.excludePaths ?? curatedEntry?.excludePaths ?? []` first (guaranteeing excluded folders like `deploy-to-vercel` or `docx` can never be vendored), then filters discovered skills to `pack.selectedSkills.includes(skill.name)` when `Array.isArray(pack.selectedSkills)`, and finally runs `filterPackSkillsForMultiSpine`.
   2. Update `collectKnownCatalogSkillsForPacks` to read `CURATED_SKILLS[source].skillNames` (filtered by `pack.selectedSkills` when set) and `CURATED_SPINES[source].stageSkills` (filtered by `pack.selectedSkills` when set) so brownfield `--adopt-skills` previews and adopts multi-skill craft packs accurately.
   3. Persist `selectedSkills` in `updatedPacks` and `resultPacks` across `syncSkillPacks` and `updateInstalledPacks`.
4. **Safe slug derivation for `#subpack` sources:**
   1. Update `extractFallbackNameFromPack` and `derivePackSlugCandidates` to strip `#...` fragment suffixes cleanly (using the sanitized `#subpack` slug as an additional prefix candidate if disambiguation is needed) so `SAFE_SKILL_NAME_RE` is always satisfied.
5. **URL-deduplicated cloning and remote SHA checks:**
   1. In `syncSkillPacks` and `updateInstalledPacks`, cache shallow clones per unique `pack.url.trim()` within `tempRoot` (`cloneCacheByUrl`) so multiple `#subpack` entries sharing an upstream URL clone once and run `discoverAndFilterPackSkills` independently against that read-only temp clone.
   2. In `checkPackUpdates`, cache `queryRemoteHeadSha(pack.url)` outcomes per unique `pack.url.trim()` within a single invocation so `git ls-remote` executes once per upstream git repository.

### 5. `cli.mjs preset`, `upgrades.mjs`, `SKILL.md`, Dogfooding, and `README.md`

1. **`cli.mjs preset` (`skills/reporig/scripts/cli.mjs`):**
   1. Emit `{ source: 'obra/superpowers', url: CURATED_SPINES['obra/superpowers'].url, kind: 'spine', installedDirs: [], commitSha: null, installedAt: null }`.
   2. Append every entry in `CURATED_SKILLS` (in catalog declaration order) where `matchesCatalogCondition(skill.defaultWhen, inspection)` is `true`, emitting `{ source: skill.source, url: skill.url, kind: skill.kind, installedDirs: [], commitSha: null, installedAt: null }` (`supabase/agent-skills#postgres-best-practices` pre-selects when `hasPostgres` is `true`, while `microsoft/postgres-skills#postgresql-best-practices` has `defaultWhen: null`).
2. **Update Mode upgrades (`skills/reporig/scripts/upgrades.mjs`):**
   1. For `CURATED_SKILLS` entries with `choiceGroup === null` and non-null `defaultWhen`, `detectLiveSignals` uses `matchesCatalogCondition(skill.defaultWhen, safeInspection)` to emit `signal:curated-skill:<source>` (`kind: "veto"`) when `source` is not yet in `existingPackSources` and `signal:curated-skill:<source>` is not yet in `alreadyEvaluated`, and `collectBaselineEvaluatedIds` records `signal:curated-skill:<source>` whenever `matchesCatalogCondition(skill.defaultWhen, safeInspection)` is `true`.
   2. For PostgreSQL (`choiceGroup === 'postgres'`), emit questionnaire detector `signal:postgres-craft` (`kind: "questionnaire"`, `category: "signal"`, `introducedIn: "unreleased"`, `trackInEvaluated: true`) when `matchesCatalogCondition('hasPostgres', safeInspection)` is `true`, neither `supabase/agent-skills#postgres-best-practices` nor `microsoft/postgres-skills#postgresql-best-practices` is in `existingPackSources`, and `'signal:postgres-craft'` is not in `alreadyEvaluated`.
   3. `signal:postgres-craft` options: `supabase-postgres` (`recommended: true`, adds `supabase/agent-skills#postgres-best-practices`), `microsoft-postgres` (`recommended: false`, adds `microsoft/postgres-skills#postgresql-best-practices`), and `none` (`recommended: false`, skips adding a Postgres pack). Include `'signal:postgres-craft'` in `collectBaselineEvaluatedIds` whenever `matchesCatalogCondition('hasPostgres', safeInspection)` is `true`.
3. **Operational playbook, dogfooding, and docs (`skills/reporig/SKILL.md`, `README.md`, `.agents/reporig.json`):**
   1. Update `skills/reporig/SKILL.md` Stage 1 to list every key in `CURATED_SPINES` (calling out `garrytan/gstack` as the portable Markdown-only subset) and `CURATED_SKILLS` across Tier 1 and Tier 2, document `selectedSkills` line-item selection, document stage-conflict prompting on overlapping checked spine stages (with auto-assignment for uncontested stages), and document the PostgreSQL dual choice when `stackSignals.hasPostgres` is `true`.
   2. Keep the `SKILL.md` Reference Example JSON minimal (`obra/superpowers` spine example) and add a brief `selectedSkills` snippet next to the `spinePrecedence` snippet.
   3. Update dogfooded `.agents/reporig.json` `evaluatedUpgrades` in `timothyjordan/reporig` so `evaluateRepoUpgrades` continues reporting `hasRecommendations: false` on this repository.
   4. Update `README.md` Stage 1 overview to describe the 5 spines, per-skill line-item selection, and two-tier vendor-neutral craft/verification catalog.

## Builder Calls (For Review)

1. **Verified live upstream folder paths and surgical exclusions:** Verified exact `SKILL.md` trees across all 17 upstream repositories (`currents-dev/playwright-best-practices-skill` uses root-child `playwright-best-practices/SKILL.md`; `trailofbits/skills` uses `plugins/<name>/skills/<skill>/SKILL.md` including `spec-to-code-compliance` and `fp-check`; `samber/cc-skills-golang` excludes personal `golang-samber-*` library skills; `emilkowalski/skills` excludes `ask-emil` and `ask-sonner`; `EveryInc/compound-engineering-plugin` excludes internal `ce-riffrec-feedback-analysis`).
2. **Update Mode Postgres questionnaire (`signal:postgres-craft`):** Because PostgreSQL has two curated alternatives (`supabase` pure Postgres vs. `microsoft` 33-doc reference), Update Mode surfaces `signal:postgres-craft` as a 3-option `questionnaire` item (with `supabase` marked `recommended: true`) rather than firing two competing single-pack `veto` items.
3. **Filtered stage skills in `AGENTS.md` and `spine-precedence.md`:** When a winning spine has `selectedSkills`, `render-agents-md.mjs` and `render-references.mjs` filter displayed stage skill examples by `selectedSkills` so unchecked skills never appear in generated docs.
4. **Sync `0.1.2` version stamp in `.agents/reporig.json` and `SKILL.md`:** `release-please` PR #7 bumped `REPORIG_VERSION` to `0.1.2` in `catalog.mjs` while `.agents/reporig.json` and the `SKILL.md` reference block remained `0.1.1`; updating both to `0.1.2` restores green `tests/skill-compliance.test.mjs` checks.

## What Is Left to the Builder

- Internal helper decomposition across `catalog.mjs`, `inspect.mjs`, `skills-manager.mjs`, and `upgrades.mjs`.
- Concise 1-line `description` strings for new `CURATED_SPINES` and `CURATED_SKILLS` entries (strictly neutral, zero em dashes, zero spaced hyphens).
- Exact test fixture organization across `tests/*.test.mjs`.
