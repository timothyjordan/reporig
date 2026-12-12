# Implementation Plan: Public Open-Source Readiness (`TJ-2308`)

> Spec: `docs/superpowers/specs/2026-12-12-open-source-readiness-design.md`

## Task Breakdown

### Task 1: Commit approved spec and implementation plan
- Write `docs/superpowers/specs/2026-12-12-open-source-readiness-design.md` and `docs/superpowers/plans/2026-12-12-open-source-readiness.md`.
- Verify: `npm test` passes; commit atomically on branch `chore/open-source-readiness`.

### Task 2: Add core open-source governance and community docs
- Create `CONTRIBUTING.md`, `GOVERNANCE.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md` (no email address), and `SUPPORT.md`.
- Update `README.md` with concise `Contributing`, `Security`, and `License` links.
- Update `AGENTS.md` (outside managed fence) with a `## Context map` pointer to `CONTRIBUTING.md` for external contributors.
- Add `tests/oss-community.test.mjs` verifying required docs, no email addresses in `CODE_OF_CONDUCT.md` / `SECURITY.md`, prose hygiene, and `README.md` cross-links.
- Verify: `npm test` and `node skills/reporig/scripts/cli.mjs audit` pass cleanly; commit atomically.

### Task 3: Add GitHub issue/PR templates, CODEOWNERS, and Dependabot config
- Create `.github/ISSUE_TEMPLATE/bug_report.yml`, `.github/ISSUE_TEMPLATE/feature_request.yml`, `.github/ISSUE_TEMPLATE/skill_pack_request.yml`, and `.github/ISSUE_TEMPLATE/config.yml`.
- Create `.github/PULL_REQUEST_TEMPLATE.md`, `.github/CODEOWNERS`, and `.github/dependabot.yml`.
- Extend `tests/oss-community.test.mjs` to verify all `.github/` template, ownership, and Dependabot files and their prose hygiene.
- Verify: `npm test` passes; commit atomically.

### Task 4: Enable npm `--provenance` in release workflow
- Update `.github/workflows/release.yml` to run `npm publish --provenance --access public`.
- Update `RELEASING.md` to document active `--provenance` publishing on the public repository.
- Update `tests/release-pipeline.test.mjs` to assert `--provenance` is enabled.
- Verify: `npm test` and `npm run build && REQUIRE_SITE_DIST=1 npm test` pass; commit atomically.

### Task 5: Apply GitHub repository settings and security hardening
- Via `gh api`: disable Wiki (`has_wiki: false`), set repository topics, enable Private Vulnerability Reporting, enable Dependabot alerts and security updates, enable secret scanning and push protection, and create a `main` branch ruleset requiring PRs and `CI` (`check`, `site`) status checks while blocking force pushes and branch deletion.
- Verify settings via `gh api` read-back.

### Task 6: Push branch, open PR, move Linear issue to In Review, and verify CI
- Push `chore/open-source-readiness` and open a PR referencing `TJ-2308` with step-by-step verification instructions.
- Move `TJ-2308` to `In Review` in Linear.
- Monitor GitHub Actions CI checks and any `roborev` review feedback until green, then stop and notify the user before merge.
