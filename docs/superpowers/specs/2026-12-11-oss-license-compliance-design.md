# Design: Open-Source License Detection, Compatibility Warnings, and Third-Party Notice Generation (`TJ-2277`)

## Intent and Why

`reporig` vendors third-party skill packs directly into target repositories under `.agents/skills/` and modifies every vendored `SKILL.md` frontmatter to stamp `metadata.internal: true` (so `npx skills add` hides vendored packs from downstream consumers). When a target repository is published under a permissive open-source license such as `Apache-2.0`, `MIT`, `BSD-3-Clause`, or `ISC`, vendoring third-party skills introduces concrete legal and attribution obligations:

1. **Copyleft and ShareAlike incompatibilities:** Vendoring a `CC-BY-SA-4.0` pack (such as `trailofbits/skills`) or a `GPL-*` / `AGPL-*` / `CC-BY-NC-*` pack into a permissive repository, especially after modifying `SKILL.md` frontmatter to add `metadata.internal: true`, creates a derivative or adaptation whose redistribution terms conflict with permissive licenses.
2. **Missing or ambiguous upstream licenses:** Some upstream repositories declare a license only in `README.md` without a root `LICENSE` file (for example `vercel-labs/agent-skills`), while custom or unmaintained repositories may carry no license at all (all rights reserved by default).
3. **Permissive attribution and modification notices:** `MIT` and `BSD` licenses require preserving copyright and permission notices; `Apache-2.0` additionally requires preserving relevant upstream `NOTICE` attributions (such as `pbakaus/impeccable`'s `NOTICE.md` for `reference/ios.md` and `reference/android.md`) and disclosing modifications (`metadata.internal: true`).

Adding deterministic license detection, compatibility evaluation, and optional third-party notice maintenance lets `reporig` surface these risks before vendoring, flag existing mismatches during updates and audits, and keep third-party attribution notices accurate automatically.

## Goals, Non-Goals, and Anti-Goals

- **Goals:**
  1. Detect the host repository's license in `scripts/inspect.mjs` from root `LICENSE*` / `COPYING*` / `UNLICENSE*` files and package manifests (`package.json`, `pyproject.toml`, `Cargo.toml`), exposing `license: { spdx, source, isOpenSource }` and curated pack compatibility advisories (`catalogLicenseAdvisories`).
  2. Add curated `license` metadata (`spdx`, `hasLicenseFile`, `hasNoticeFile`, `notes`) to all entries in `scripts/catalog.mjs` (spines, skills, and self-vendored `timothyjordan/reporig`).
  3. Extract upstream pack licenses (`LICENSE*`, `COPYING*`, `UNLICENSE*`, pack-local license files such as `skills/frontend-design/LICENSE.txt`, and `README*` / manifest fallbacks), `NOTICE*` files, and copyright lines during `apply` and `update-skills`, persisting `license: { spdx, licenseFile, noticeFile, copyright }` on each `skills.packs[]` entry (and `skills.selfLicense` for self-vendored `timothyjordan/reporig`) in `.agents/reporig.json`.
  4. Evaluate host vs pack license compatibility across three surfaces:
     - Setup Mode (Stage 1 warnings next to affected packs, and excluding incompatible packs from `cli.mjs preset` smart defaults).
     - Update Mode (`check-upgrades` / `draft-upgrades` advisories for incompatible installed packs, missing/unconfigured notices in OSS repos, and `drift:third-party-notices`).
     - `/reporig audit` (read-only `licensing` scorecard and findings for incompatible packs, missing licenses, and missing/drifted third-party notices).
  5. Support optional third-party notice maintenance via `skills.thirdPartyNotices` (`"file"` | `"per-skill"` | `"none"`), defaulting to `"file"` in `cli.mjs preset` when `inspection.license.isOpenSource === true` and `"none"` otherwise:
     - `"file"`: deterministically render and maintain `.agents/THIRD_PARTY_NOTICES.md` with a summary table, verbatim copyright/license texts, relevant upstream `NOTICE*` attributions, and explicit `metadata.internal: true` modification disclosure, pruning removed packs automatically on `apply`.
     - `"per-skill"`: copy upstream `LICENSE*` and relevant `NOTICE*` files into each pack's vendored skill directories (and remove stale reporig-managed `.agents/THIRD_PARTY_NOTICES.md`).
     - `"none"`: disable notice generation and remove stale reporig-managed `.agents/THIRD_PARTY_NOTICES.md` on `apply`.
  6. Update `skills/reporig/SKILL.md` and `skills/reporig-audit/SKILL.md` playbooks and add comprehensive unit and E2E tests.
- **Non-Goals:**
  - Providing formal legal advice or parsing arbitrary custom commercial EULAs.
  - Bumping `schemaVersion` (all new fields in `.agents/reporig.json` are backward-compatible additions to `schemaVersion: 1`).
  - Persisting full raw upstream `LICENSE` or `NOTICE` file bodies inside `.agents/reporig.json` (only compact structured metadata lives in JSON; verbatim texts live in `.agents/THIRD_PARTY_NOTICES.md` or per-skill files).
- **Anti-Goals:**
  - Never mutate `.agents/THIRD_PARTY_NOTICES.md` or vendored skill files during `inspect`, `audit`, `check-upgrades`, or `apply --dry-run`.
  - Never make network calls during `inspect`, `audit`, `check-upgrades`, `draft-upgrades`, or `apply --skip-skills`.
  - Never leave partially updated notice files behind when `cli.mjs apply` fails and rolls back.

## Constraints

- Zero external npm runtime dependencies; Node.js 20+ native ESM only.
- All new and existing unit, E2E, and compliance tests (`npm test`) must pass.
- All code, docs, and generated notices must use plain, direct English with zero em dashes or spaced hyphens as sentence punctuation.
- Existing private or unlicensed test repositories (without a root `LICENSE` file) must remain unaffected in `preset` defaults (`thirdPartyNotices: "none"`, no false copyleft default exclusions).

## Approaches Considered

1. **Approach 1 (Picked): Dedicated `skills/reporig/scripts/licenses.mjs` engine + existing notice section reuse**
   - Centralizes SPDX normalization, text fingerprinting, host license detection, upstream clone extraction (including path-relevant `NOTICE*` filtering), compatibility evaluation, deterministic `.agents/THIRD_PARTY_NOTICES.md` rendering, and drift inspection in one zero-dependency module imported by `inspect.mjs`, `skills-manager.mjs`, `upgrades.mjs`, `audit.mjs`, and `cli.mjs`.
   - Parses existing `.agents/THIRD_PARTY_NOTICES.md` sections so partial `update-skills --packs <subset>` or `apply --skip-skills` can preserve verbatim license texts for untouched packs while pruning removed packs without network clones.
   - Tradeoff: adds one new script module (`licenses.mjs`), which keeps `inspect.mjs` and `skills-manager.mjs` focused and avoids circular dependencies.
2. **Approach 2 (Rejected): Inline license logic across `inspect.mjs`, `skills-manager.mjs`, and `upgrades.mjs` + storing raw license texts in `.agents/reporig.json`**
   - Bloats `.agents/reporig.json` by tens of kilobytes per repo and scatters compatibility rules across multiple files where they can drift out of sync.

## Design Details

### 1. Shared License Engine (`skills/reporig/scripts/licenses.mjs`)

- **License family classification and SPDX normalization:**
  - `normalizeSpdxId(raw)`: normalizes common identifiers and aliases (`Apache-2.0`, `MIT`, `ISC`, `BSD-3-Clause`, `BSD-2-Clause`, `0BSD`, `MPL-2.0`, `GPL-2.0-only`, `GPL-2.0-or-later`, `GPL-3.0-only`, `GPL-3.0-or-later`, `LGPL-2.1-only`, `LGPL-2.1-or-later`, `LGPL-3.0-only`, `LGPL-3.0-or-later`, `AGPL-3.0-only`, `AGPL-3.0-or-later`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-SA-3.0`, `CC-BY-NC-4.0`, `CC-BY-NC-SA-4.0`, `CC0-1.0`, `Unlicense`, `BSL-1.0`, `BlueOak-1.0.0`, `Zlib`, `proprietary`, `unlicensed`, `unknown`). Maps npm `"UNLICENSED"` and `"Proprietary"` to `"proprietary"`, and ignores `"SEE LICENSE IN ..."` so file-based detection takes over.
  - `classifyLicenseFamily(spdx)`: classifies into `'permissive'`, `'weak-copyleft'`, `'strong-copyleft'`, `'share-alike'`, `'non-commercial'`, or `'non-oss'`.
  - `isOpenSourceSpdx(spdx)`: returns `true` for `'permissive'`, `'weak-copyleft'`, `'strong-copyleft'`, `'share-alike'`, and compound `OR`/`AND` expressions where every component is open source; returns `false` for `'non-commercial'`, `'proprietary'`, `'unlicensed'`, and `'unknown'`.
  - `identifyLicenseFromText(text)`: deterministic canonical fingerprint matching for root/pack `LICENSE*`, `COPYING*`, and `UNLICENSE*` files, distinguishing `BSD-3-Clause` vs `BSD-2-Clause`, `GPL`/`LGPL`/`AGPL` versions and `-only` vs `-or-later`, `CC-BY-SA` vs `CC-BY-NC` vs `CC-BY` vs `CC0-1.0`, `Apache-2.0`, `MIT`, `ISC`, `MPL-2.0`, `Unlicense`, and explicit proprietary/all-rights-reserved text.
  - `extractCopyrightLines(text)`: extracts up to 3 unique copyright lines while skipping template placeholders such as `Copyright [yyyy] [name of copyright owner]`.

- **Host repository detection (`detectRepoLicense(rootDir, manifests)`):**
  - Scans root entries case-insensitively for regular files matching `LICENSE*`, `COPYING*`, `UNLICENSE*` (preferring `LICENSE`, `LICENSE.md`, `LICENSE.txt`, then other `LICENSE*`, then `COPYING*`, then `UNLICENSE*`).
  - Identifies license from file text first; if unrecognized (`unknown`) or no license file exists, checks `package.json` (`license` string or legacy `{ type }`), `pyproject.toml` (`[project]` `license = "..."` or `{ text = "..." }`, `[tool.poetry]` `license = "..."`), and `Cargo.toml` (`[package]` `license = "..."`).
  - Returns `{ spdx, source, isOpenSource }` where `source` is the matched filename (e.g. `'LICENSE'`, `'package.json'`, `'pyproject.toml'`, `'Cargo.toml'`) or `'none'`.

- **Upstream pack license and NOTICE extraction (`inspectUpstreamPackLicense(cloneDir, options)`):**
  - Inspects pack-local skill directories first (walking up to, not including, repo root) for `LICENSE*` / `COPYING*` / `UNLICENSE*` and `NOTICE*` files (handling multi-license repos like `anthropics/skills` where `skills/frontend-design/LICENSE.txt` defines the subpack's Apache-2.0 license).
  - Falls back to repo root `LICENSE*` / `COPYING*` / `UNLICENSE*` and `NOTICE*`.
  - When no `LICENSE*` / `COPYING*` file exists, falls back to scanning pack-local then root `README*` for explicit license sections (`## License`) or declarations (`Licensed under the MIT License`, license badges), then package manifests; otherwise returns `spdx: 'unknown'`.
  - Filters Markdown `NOTICE*` files via `filterRelevantNoticeContent(noticeText, cloneDir, vendoredSourceRelPaths)`: for each `## ` subsection, if it references existing non-vendored repo paths in `cloneDir` (such as `extension/fonts/` or `extension/walks/consent-rules.js`) and references zero vendored skill paths (such as `skill/reference/ios.md` or `reference/android.md`), omits that unrelated subsection. Falls back to full verbatim `NOTICE*` text if all subsections would be excluded.
  - Returns `{ metadata: { spdx, licenseFile, noticeFile, copyright }, licenseText, noticeText }`.

- **Compatibility evaluator (`evaluateLicenseCompatibility(hostLicense, packLicense, source)`):**
  - Returns `{ status, severity, code, message }` where:
    - **Incompatible (`status: 'incompatible'`, `severity: 'high'`):**
      - Copyleft or ShareAlike pack (`CC-BY-SA-*`, `GPL-*`, `AGPL-*`) in a permissive OSS host (`Apache-2.0`, `MIT`, `BSD-*`, `ISC`, etc.): explicitly notes that `reporig` modifies vendored `SKILL.md` frontmatter (`metadata.internal: true`), creating an adaptation/derivative under ShareAlike/copyleft terms that conflicts with the host's permissive license.
      - Non-commercial pack (`CC-BY-NC-*`) in any OSS host.
      - Cross-copyleft or version conflict (for example `CC-BY-SA-*`, `Apache-2.0`, `LGPL-3.0-*`, or `GPL-3.0-*` in `GPL-2.0-only` / `LGPL-2.1-only`, and `GPL-2.0-only` in `GPL-3.0-*` / `AGPL-3.0-*`).
    - **Missing / ambiguous license (`status: 'warning'`):**
      - README-only declaration (`licenseFile === null` / `hasLicenseFile === false` with recognized `spdx`, e.g. `MIT`): `code: 'readme-only-license'`, `severity: 'low'` (OSS host) or `'info'` (non-OSS host). Clearly distinguishes README-only declarations from unlicensed repos.
      - Truly unlicensed or unknown (`spdx === 'unknown' || spdx === 'unlicensed'`): `code: 'missing-license'`, `severity: 'medium'` (OSS host) or `'low'` (non-OSS host).
    - **Permissive attribution notice (`status: 'notice'`, `severity: 'info'`):**
      - `Apache-2.0` in a compatible OSS host (such as permissive, `GPL-2.0-or-later`, or `GPL-3.0-*` hosts): `code: 'apache-attribution'`, noting `LICENSE`, relevant `NOTICE` preservation, and modification disclosure (`metadata.internal: true`).
      - `MIT` / `BSD-*` / `ISC` in OSS host: `code: 'permissive-attribution'`, noting copyright and permission notice preservation.
    - **Compatible (`status: 'compatible'`, `severity: 'info'`):** matching or non-conflicting cases (or non-OSS private host repos with permissive packs).
  - `isPackCompatibleForDefault(hostLicense, catalogEntry)`: returns `false` when `evaluateLicenseCompatibility` returns `status === 'incompatible'`.

- **Deterministic `.agents/THIRD_PARTY_NOTICES.md` rendering, parsing, and drift checks:**
  - Managed marker at line 1: `<!-- Managed by /reporig (.agents/reporig.json). Do not hand-edit; run /reporig apply or update-skills to refresh. -->`
  - Contains:
    1. `# Third-Party Notices`
    2. `## Modification Disclosure`: explicit statement that `reporig` adds `metadata.internal: true` to each vendored `SKILL.md` YAML frontmatter (and prefixes directory names on collision).
    3. `## Vendored Skill Packs`: Markdown summary table (`Pack | Pinned SHA | Vendored Skills | License`) sorted deterministically by `source` (including `timothyjordan/reporig` when self-vendored).
    4. Per-pack sections (`## <source>`) sorted by `source`, showing source URL, pinned commit SHA, SPDX license, copyright, license file (or README-only / missing note), verbatim upstream `LICENSE*` text inside a safe fenced code block, and `### Upstream NOTICE (<noticeFile>)` with preserved relevant `NOTICE*` text when present.
  - `parseThirdPartyNoticesFile(content)`: parses the managed marker, modification disclosure presence, summary table rows, and per-pack verbatim license/notice blocks (so partial updates can reuse untouched pack texts and `check-upgrades` / `audit` can check drift deterministically offline).
  - `checkThirdPartyNoticesDrift(cwd, config)`: validates `"file"`, `"per-skill"`, and `"none"` modes against disk state and returns `{ drifted, missing, reasons, requiresSkillSync }`.

### 2. Catalog, Schema, Inspect, and Profiles Updates

- **`catalog.mjs`:**
  - Export `THIRD_PARTY_NOTICE_MODES = ['file', 'per-skill', 'none']` and `REPORIG_SELF_LICENSE`.
  - Add `license: { spdx, hasLicenseFile, hasNoticeFile?, notes }` to every entry in `CURATED_SPINES` and `CURATED_SKILLS`, verified against upstream repositories (`trailofbits/skills#*` as `CC-BY-SA-4.0`, `vercel-labs/agent-skills#*` as `MIT` with `hasLicenseFile: false`, `pbakaus/impeccable` as `Apache-2.0` with `hasNoticeFile: true`, `anthropics/skills#frontend-design` as `Apache-2.0` in `skills/frontend-design/LICENSE.txt`, `timothyjordan/a14y` as `Apache-2.0`, and remaining verified repos as `MIT`).
- **`schema.mjs`:**
  - Add `skills.thirdPartyNotices` (`'file' | 'per-skill' | 'none'`, defaulting to `'none'` in `validateConfig` and `buildConfigFromPreset` when omitted).
  - Add optional `license: { spdx, licenseFile, noticeFile, copyright }` on each `skills.packs[]` entry and optional `skills.selfLicense` with the same shape.
- **`inspect.mjs`:**
  - Detect host repository license via `detectRepoLicense(rootDir, { pkgJson, pyprojectText, cargoText })` and expose `license: { spdx, source, isOpenSource }`.
  - Expose `catalogLicenseAdvisories`: map/list of curated packs whose compatibility with the host license is `'incompatible'` or `'warning'` (with `source`, `spdx`, `status`, `severity`, `code`, `message`, `excludeFromDefaults`).
- **`profiles.mjs`:**
  - Preserve `skills.thirdPartyNotices` in portable preferences; strip runtime `license` from `skills.packs[]` and omit `skills.selfLicense` in `extractFromNormalizedConfig`.

### 3. Skill Vendoring, Apply, and Update-Skills Integration

- **`skills-manager.mjs`:**
  - During `syncSkillPacks` and `updateInstalledPacks`, inspect every cloned pack via `inspectUpstreamPackLicense`, attach `license: { spdx, licenseFile, noticeFile, copyright }` to each returned pack entry, and capture verbatim `licenseText` and `noticeText`.
  - Inspect self-vendored `timothyjordan/reporig` license (from `selfCloneDir` on remote self-update, or from local package root `path.resolve(selfSkillDir, '..', '..')` when self-vendoring locally) and return `selfLicense` plus raw self license text.
  - When `config.skills.thirdPartyNotices === 'per-skill'`, write each pack's upstream `LICENSE*` and relevant `NOTICE*` files into each of its vendored skill directories (and `reporig`'s `LICENSE` into `reporig` and `reporig-audit` when self-vendored) before `syncClaudeSkillsBridge` so `.claude/skills` mirrors stay synced.
  - Return `licenseArtifacts` (map of `source -> { license, licenseText, noticeText }`) alongside `packs` and `selfLicense`.
- **`cli.mjs`:**
  - `handlePreset`: exclude curated packs where `!isPackCompatibleForDefault(inspection.license, skill)` from smart defaults; set `skills.thirdPartyNotices` to `inspection.license.isOpenSource ? 'file' : 'none'`.
  - `handleApply`:
    - Preview planned notice actions (`thirdPartyNotices: { mode, filePath, wouldWrite, wouldRemove }`) and license compatibility warnings (`licenseWarnings`) in `--dry-run` output.
    - Snapshot `.agents/THIRD_PARTY_NOTICES.md` in `capturePreApplySnapshot` and restore it in `restorePreApplySnapshot` on failure.
    - After syncing skills (or during `--skip-skills`), maintain `.agents/THIRD_PARTY_NOTICES.md` when mode is `"file"` (merging fresh clone texts with cached untouched sections and pruning removed packs), or remove reporig-managed `.agents/THIRD_PARTY_NOTICES.md` when mode is `"per-skill"` or `"none"`.
    - Persist detected `license` on each pack and `skills.selfLicense` in `.agents/reporig.json`.
  - `handleUpdateSkills`:
    - Refresh `license` on updated packs (and `selfLicense` when self-updated), update `.agents/THIRD_PARTY_NOTICES.md` (preserving cached verbatim texts for untouched packs when `--packs` is selective) or per-skill files when enabled, and persist updated `.agents/reporig.json`.

### 4. Update Mode (`upgrades.mjs`) and Audit (`audit.mjs`)

- **`upgrades.mjs`:**
  - In `detectLiveSignals`: skip `signal:curated-skill:<source>` when `!isPackCompatibleForDefault(inspection.license, skill)`.
  - Add upgrade advisory `2026-12-11-third-party-notices` (`kind: 'questionnaire'`, `category: 'license'`, `trackInEvaluated: true`): applies when `inspection?.license?.isOpenSource === true`, `config.skills.thirdPartyNotices === 'none'`, and installed packs exist; offers `"file"` (Recommended), `"per-skill"`, or `"none"`.
  - Add live license compatibility checks in `detectLiveSignals`:
    - For each installed pack in `config.skills.packs`, evaluate compatibility against `inspection.license` (using `pack.license` or curated catalog fallback).
    - Emit `license:incompatible:<source>` (`kind: 'veto'`, `category: 'license'`, `trackInEvaluated: true`, `changesConfig: true`, `requiresApply: true`, `requiresSkillSync: true`, transform removes the incompatible pack from `skills.packs` and cleans up `spinePrecedence` if applicable).
    - Emit `license:missing:<source>` (`kind: 'questionnaire'`, `category: 'license'`, `trackInEvaluated: true`) when an installed pack in an OSS repo has no detectable license (`spdx === 'unknown' || spdx === 'unlicensed'` and `licenseFile === null`), offering `remove-pack` or `keep-acknowledged`.
  - Add live drift detector `detectThirdPartyNoticesDrift(cwd, config)` emitting `id: 'drift:third-party-notices'` (`kind: 'veto'`, `category: 'drift'`, `trackInEvaluated: false`, `requiresApply: true`, `requiresSkillSync` determined by whether fresh license cloning is needed). Handle `drift:third-party-notices` in `draftUpgradedConfig`.
  - Include `skills.thirdPartyNotices` in `draftUpgradedConfig`'s config-change check so switching notice modes triggers `requiresApply: true` (and `requiresSkillSync: true` when enabling `"file"` or `"per-skill"`).
- **`audit.mjs`:**
  - Detect host license and evaluate all configured `skills.packs` (plus notice presence/drift).
  - Return a `licensing` object in `auditRepo(cwd)` output with `hostLicense`, `thirdPartyNoticesMode`, `noticesPresent`, `noticesDrifted`, and per-pack `packs[]` compatibility summaries.
  - Emit findings (without falsely triggering `needsProgressiveDisclosureMigration`):
    - `incompatible-pack-license` (`severity: 'high'`) for copyleft/ShareAlike/non-commercial packs in incompatible OSS repos.
    - `missing-pack-license` (`severity: 'medium'` for truly unlicensed/unknown packs; `severity: 'low'` for README-only declarations without a root `LICENSE` file in OSS repos).
    - `missing-third-party-notices` (`severity: 'medium'`) when `hostLicense.isOpenSource === true`, packs are installed, and either `thirdPartyNotices === 'none'` or notices are missing/drifted on disk.

### 5. Playbooks and Dogfooding

- Update `skills/reporig/SKILL.md`:
  - Setup Mode: report detected `license` from `inspect`; display compatibility warnings next to affected packs in Stage 1 (excluding incompatible packs from defaults); ask/confirm `skills.thirdPartyNotices` (`"file"` recommended for OSS repos, `"per-skill"`, or `"none"`); update `.agents/reporig.json` Reference Example.
  - Update Mode: document license compatibility advisories and `drift:third-party-notices`.
- Update `skills/reporig-audit/SKILL.md`:
  - Document the `licensing` telemetry summary and license compatibility / third-party notice findings in the Three-Tier Context Scorecard.
- Dogfooding on `timothyjordan/reporig` (`Apache-2.0`):
  - Pending maintainer confirmation (see approval prompt): recommended path is to enable `skills.thirdPartyNotices: "file"`, remove `trailofbits/skills#appsec` (`CC-BY-SA-4.0`, incompatible with `Apache-2.0`) from `reporig`'s own `.agents/reporig.json` and `.agents/skills/`, generate `.agents/THIRD_PARTY_NOTICES.md`, record `license` metadata for the remaining packs, and confirm `audit` and `check-upgrades` status.

## Left to the Builder

- Exact regex patterns and helper decomposition inside `skills/reporig/scripts/licenses.mjs` for SPDX fingerprinting and `NOTICE*` Markdown section splitting.
- Exact formatting details of `THIRD_PARTY_NOTICES.md` metadata bullets and code fence escaping when upstream license text contains backticks.
