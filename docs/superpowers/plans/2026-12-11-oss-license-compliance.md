# Implementation Plan: Open-Source License Detection, Compatibility Warnings, and Third-Party Notice Generation (`TJ-2277`)

> Spec: `docs/superpowers/specs/2026-12-11-oss-license-compliance-design.md`

## Task Breakdown

### Task 1: Create `skills/reporig/scripts/licenses.mjs` core engine and unit tests (`tests/licenses.test.mjs`)
- Implement SPDX normalization (`normalizeSpdxId`), license family classification (`classifyLicenseFamily`, `isOpenSourceSpdx`), canonical license text identification (`identifyLicenseFromText`), and copyright extraction (`extractCopyrightLines`).
- Implement `detectRepoLicense(rootDir, { pkgJson, pyprojectText, cargoText })` scanning root `LICENSE*` / `COPYING*` / `UNLICENSE*` files and package manifests (`package.json`, `pyproject.toml`, `Cargo.toml`).
- Implement `inspectUpstreamPackLicense(cloneDir, { skillSourceDirs })` with pack-local license precedence, root fallback, README/manifest fallback, and path-aware `filterRelevantNoticeContent` for Markdown `NOTICE*` files (including `pbakaus/impeccable`'s `NOTICE.md` structure).
- Implement `evaluateLicenseCompatibility`, `isPackCompatibleForDefault`, and `evaluateCatalogCompatibility`.
- Implement deterministic `.agents/THIRD_PARTY_NOTICES.md` rendering (`renderThirdPartyNotices`), parsing (`parseThirdPartyNoticesFile`), and offline drift verification (`checkThirdPartyNoticesDrift`).
- Add thorough unit tests in `tests/licenses.test.mjs` covering all SPDX families, host detection precedence, upstream extraction (root, pack-local, README-only, unlicensed, `NOTICE.md` path filtering), compatibility matrix, deterministic notice rendering/parsing, and drift detection.
- Verify: `node --test tests/licenses.test.mjs` passes; commit atomically.

### Task 2: Update `catalog.mjs`, `schema.mjs`, `profiles.mjs`, and `inspect.mjs`
- Add `THIRD_PARTY_NOTICE_MODES`, `REPORIG_SELF_LICENSE`, and verified `license` metadata to every entry in `CURATED_SPINES` and `CURATED_SKILLS` in `skills/reporig/scripts/catalog.mjs`.
- Update `skills/reporig/scripts/schema.mjs` to validate and normalize `skills.thirdPartyNotices`, `skills.packs[].license`, and `skills.selfLicense`.
- Update `skills/reporig/scripts/profiles.mjs` to preserve `skills.thirdPartyNotices` in portable profiles while stripping runtime `license` fields from packs and omitting `skills.selfLicense`.
- Update `skills/reporig/scripts/inspect.mjs` to expose `license: { spdx, source, isOpenSource }` and `catalogLicenseAdvisories`.
- Update and extend `tests/schema.test.mjs`, `tests/profiles.test.mjs`, and `tests/inspect.test.mjs`.
- Verify: `node --test tests/schema.test.mjs tests/profiles.test.mjs tests/inspect.test.mjs` passes; commit atomically.

### Task 3: Integrate upstream license extraction and notice maintenance into `skills-manager.mjs` and `cli.mjs`
- Update `skills/reporig/scripts/skills-manager.mjs`:
  - Extract and attach `license` metadata for every cloned pack in `syncSkillPacks` and `updateInstalledPacks`, plus `selfLicense` for self-vendored `timothyjordan/reporig`.
  - Support `per-skill` notice mode by copying upstream `LICENSE*` and relevant `NOTICE*` files into vendored skill directories (before `syncClaudeSkillsBridge`).
  - Return captured `licenseArtifacts` and `selfLicense` alongside updated packs.
- Update `skills/reporig/scripts/cli.mjs`:
  - In `handlePreset`, exclude license-incompatible packs from smart defaults and set `skills.thirdPartyNotices` to `'file'` when `inspection.license.isOpenSource === true`, else `'none'`.
  - In `handleApply`, preview notice actions and compatibility warnings in `--dry-run`, snapshot and roll back `.agents/THIRD_PARTY_NOTICES.md` on failure, render/maintain `.agents/THIRD_PARTY_NOTICES.md` in `"file"` mode (reusing cached untouched pack texts and removing pruned packs), remove stale managed `.agents/THIRD_PARTY_NOTICES.md` in `"per-skill"` / `"none"` modes, and persist `license` and `selfLicense` in `.agents/reporig.json`.
  - In `handleUpdateSkills`, refresh pack and self license metadata and maintain `.agents/THIRD_PARTY_NOTICES.md` / per-skill notices cleanly (preserving untouched packs on selective `--packs` runs).
- Extend `tests/skills-manager.test.mjs` and `tests/cli-e2e.test.mjs` with end-to-end tests covering `"file"`, `"per-skill"`, `"none"`, pack pruning, partial `update-skills`, and rollback.
- Verify: `node --test tests/skills-manager.test.mjs tests/cli-e2e.test.mjs` passes; commit atomically.

### Task 4: Wire compatibility advisories and notice drift into `upgrades.mjs` and `audit.mjs`
- Update `skills/reporig/scripts/upgrades.mjs`:
  - Skip license-incompatible packs in `detectLiveSignals` (`signal:curated-skill:*`) and `collectBaselineEvaluatedIds`.
  - Add `2026-12-11-third-party-notices` questionnaire advisory for OSS repos with `thirdPartyNotices: "none"` and installed packs.
  - Add live `license:incompatible:<source>` (veto) and `license:missing:<source>` (questionnaire) advisories for installed packs conflicting with the host repo's OSS license.
  - Add live `drift:third-party-notices` detector and handle it in `draftUpgradedConfig` alongside config diffs for `skills.thirdPartyNotices`.
- Update `skills/reporig/scripts/audit.mjs`:
  - Add `licensing` section (`hostLicense`, `thirdPartyNoticesMode`, `noticesPresent`, `noticesDrifted`, `packs`) to `auditRepo` output.
  - Emit `incompatible-pack-license`, `missing-pack-license`, and `missing-third-party-notices` findings without falsely setting `needsProgressiveDisclosureMigration`.
- Extend `tests/upgrades.test.mjs` and `tests/audit.test.mjs`.
- Verify: `node --test tests/upgrades.test.mjs tests/audit.test.mjs` passes; commit atomically.

### Task 5: Update playbooks, docs, dogfooding, and compliance tests
- Update `skills/reporig/SKILL.md` to document host license reporting, Stage 1 compatibility warnings and smart-default exclusions, `skills.thirdPartyNotices` selection, Update Mode license advisories / `drift:third-party-notices`, and the updated `.agents/reporig.json` reference example.
- Update `skills/reporig-audit/SKILL.md` to document the `licensing` telemetry and findings in the read-only scorecard.
- Update `.agents/references/architecture.md` and `README.md` with concise `licenses.mjs` and third-party notice documentation.
- Apply the user-approved dogfooding choice for `timothyjordan/reporig` and update `tests/skill-compliance.test.mjs` (including prose hygiene checks on all new files).
- Run full `npm test` and confirm 100% green output before pushing branch and opening PR.
