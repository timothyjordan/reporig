# Design Spec: Public Open-Source Readiness (`TJ-2308`)

## Context

`timothyjordan/reporig` is now a public repository under Apache License 2.0, with third-party skill attribution managed in `.agents/THIRD_PARTY_NOTICES.md` and automated npm publishing via `release-please` and OIDC Trusted Publishing. However, GitHub's community health profile scores 42%, `main` has no branch protection or rulesets, GitHub security features are disabled, external contributors have no guidance reconciling `AGENTS.md`'s internal Linear workflow, and `.github/workflows/release.yml` still omits `--provenance` from when the repository was private.

## Goals

1. Bring GitHub Community Health to 100% with clear, concise, repo-specific open-source files (`CONTRIBUTING.md`, `GOVERNANCE.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`).
2. Add structured GitHub contribution scaffolding (`.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/CODEOWNERS`, `.github/dependabot.yml`).
3. Keep contact channels email-free by routing security reports through GitHub Private Vulnerability Reporting and conduct reports through maintainer GitHub profile contact links or private reporting channels.
4. Reconcile external contributor workflows with `AGENTS.md` so outside contributors know they use GitHub Issues and PRs without needing Linear or `roborev` access.
5. Enable Sigstore `--provenance` attestations in `.github/workflows/release.yml` now that the repository is public, and update `RELEASING.md` and `tests/release-pipeline.test.mjs`.
6. Harden GitHub repository settings directly: disable the unused Wiki, add discoverability topics, enable Private Vulnerability Reporting, Dependabot alerts and security updates, secret scanning and push protection, and protect `main` with a branch ruleset requiring PRs and passing CI checks.

## Non-Goals

- Changing runtime CLI behavior, schema, or published npm package contents in `skills/`.
- Enabling GitHub Discussions (Issues remain the single public tracker).
- Publishing a personal email address in repository files.
- Adopting a CLA or DCO bot (Apache-2.0 Section 5 covers inbound contributions cleanly).

## Design Details

### 1. Core Community and Governance Files

- **`CONTRIBUTING.md`**:
  - Prerequisites (`Node.js >= 20`, `git`) and local verification (`npm test`, `npm run build && REQUIRE_SITE_DIST=1 npm test`).
  - Workflow for external contributors: fork, branch from `main`, open a GitHub Issue before large design changes, use Conventional Commits (which drive `release-please`), follow plain-English prose rules (no em dashes or spaced hyphens).
  - Clear explanation that external contributors use GitHub Issues and PRs only; Linear (`project: reporig`) and `roborev` in `AGENTS.md` are maintainer-internal tools.
  - Criteria for proposing new curated skill packs (permissive OSS license such as MIT, Apache-2.0, BSD, or ISC; vendor-neutral scope; active upstream; valid `SKILL.md` frontmatter).
  - Explicit policy welcoming AI-assisted contributions when reviewed, understood, and verified against specs and tests by the contributor.
  - Inbound license statement referencing Apache-2.0 Section 5.
- **`GOVERNANCE.md`**:
  - Solo-maintainer model (`@timothyjordan`) for `0.x`: scope of maintainer authority, consensus-first discussion on issues/PRs, how curated skill catalog additions and removals are decided, criteria and process for adding co-maintainers as community activity grows, and succession/archival policy.
- **`SECURITY.md`**:
  - Supported versions (latest `0.x` release).
  - Private reporting via GitHub Private Vulnerability Reporting (`https://github.com/timothyjordan/reporig/security/advisories/new`); no email address and no public issues for vulnerabilities.
  - In-scope surfaces: `reporig` CLI and scripts, vendored skill installer and supply-chain handling, bundled `linear-cli.mjs` template, and `reporig.dev`.
  - Target response cadence (initial acknowledgment within 7 days, coordinated disclosure after a fix is available).
- **`CODE_OF_CONDUCT.md`**:
  - Contributor Covenant v2.1 text adapted to `timothyjordan/reporig` with no email address: reports go privately to `@timothyjordan` via GitHub's private reporting form (`https://github.com/timothyjordan/reporig/security/advisories/new`, prefixed `[Code of Conduct]`, visible only to repository maintainers) or GitHub's Report Abuse form if needed.
- **`SUPPORT.md`**:
  - Concise routing table directing documentation questions, bug reports, feature and skill-pack proposals, and security reports to the right URLs (without referencing Discussions or Wiki).
- **`README.md` and `AGENTS.md`**:
  - Add brief `Contributing`, `Security`, and `License` sections at the bottom of `README.md` linking to the new files and `.agents/THIRD_PARTY_NOTICES.md`.
  - Add one line in `AGENTS.md` under `## Context map` pointing to `CONTRIBUTING.md` for external contributors (outside `<!-- reporig:start -->` / `<!-- reporig:end -->`, staying well inside Tier 1 line budgets).

### 2. GitHub Templates, Ownership, and Dependabot

- **`.github/ISSUE_TEMPLATE/`**:
  - `bug_report.yml`: structured fields for summary, `reporig` version, Node version, coding harness, reproduction steps, expected vs. actual behavior, and logs.
  - `feature_request.yml`: problem statement, proposed solution, alternatives considered, and optional spec willingness.
  - `skill_pack_request.yml`: upstream `owner/repo` URL, license SPDX identifier, pack type (`spine`, `core`, `stack`), target skills, and why it fits `reporig`'s permissive, vendor-neutral criteria.
  - `config.yml`: `blank_issues_enabled: false`, plus contact links to `SECURITY.md` / Private Vulnerability Reporting and `README.md` / `https://reporig.dev`.
- **`.github/PULL_REQUEST_TEMPLATE.md`**:
  - Summary, linked GitHub issue, step-by-step verification instructions, and a concise checklist covering `npm test`, site build when `site/` changes, Conventional Commit title, no secrets, and plain-English prose.
- **`.github/CODEOWNERS`**:
  - Assign `@timothyjordan` as default owner (`*`).
- **`.github/dependabot.yml`**:
  - Weekly updates for `github-actions` (root `/`) and `npm` (`/site`) with grouped minor/patch updates to keep PR noise low.

### 3. npm Provenance in Release Pipeline

- Update `.github/workflows/release.yml` publish step to run `npm publish --provenance --access public` and update the surrounding comment to reflect public visibility.
- Update `RELEASING.md` to document active `--provenance` publishing via Sigstore and GitHub OIDC.
- Update `tests/release-pipeline.test.mjs` to assert `npm publish --provenance --access public` and remove the private-repo negative assertion.

### 4. GitHub Repository Hardening

Apply via `gh api`:
- Disable Wiki (`has_wiki: false`), keep Discussions disabled (`has_discussions: false`).
- Set repository topics (`agents-md`, `ai-agents`, `claude-code`, `codex`, `cursor`, `github-copilot`, `agent-skills`, `sdlc`, `developer-tools`).
- Enable Private Vulnerability Reporting, Dependabot vulnerability alerts, Dependabot automated security updates, secret scanning, and secret scanning push protection.
- Create a `main` branch ruleset requiring pull requests before merging, requiring `check` and `site` status checks from `CI`, and blocking force pushes and branch deletion (with repository admin bypass so maintainer emergency fixes and release-PR merges remain smooth).

### 5. Verification Oracle

Add `tests/oss-community.test.mjs` validating as a black-box oracle:
- Presence and non-empty required sections of `CONTRIBUTING.md`, `GOVERNANCE.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/CODEOWNERS`, `.github/dependabot.yml`, and all four `.github/ISSUE_TEMPLATE/*.yml` files.
- No email addresses (`@` email pattern) appear in `CODE_OF_CONDUCT.md` or `SECURITY.md`.
- Prose hygiene (no em dashes or spaced hyphens as sentence punctuation) across all new docs, templates, and spec/plan files.
- `README.md` links to `CONTRIBUTING.md`, `GOVERNANCE.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, and `LICENSE`.
- `reporig` self-audit (`node skills/reporig/scripts/cli.mjs audit`) reports zero broken pointers and green Tier 1 line budgets.
- Full `npm test` and `npm run build && REQUIRE_SITE_DIST=1 npm test` pass.
