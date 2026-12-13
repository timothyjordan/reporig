# Contributing to reporig

Contributions are welcome, including bug reports, documentation improvements, curated skill pack proposals, and code pull requests. By participating in this project, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

For security vulnerabilities, do not open a public issue or pull request. Follow [SECURITY.md](SECURITY.md) to report privately.

## Issue tracking and external contributors

External contributors use GitHub Issues and Pull Requests only. References to Linear (`project: reporig`) and `roborev` in [AGENTS.md](AGENTS.md) describe internal maintainer tooling; outside contributors do not need access to either tool.

## Prerequisites and local setup

- Node.js 20 or newer (zero external runtime dependencies for the core CLI)
- `git` CLI

Clone your fork and run the test suite:

```bash
npm test
```

If your changes touch `site/`, also build the landing page and run the full verification suite:

```bash
npm run build && REQUIRE_SITE_DIST=1 npm test
```

Before submitting changes that edit `AGENTS.md`, `skills/`, or documentation pointers, run `reporig`'s own context audit to confirm Tier 1 budgets and links stay green:

```bash
node skills/reporig/scripts/cli.mjs audit
```

## Making changes

1. **Discuss large changes first:** Open a [GitHub Issue](https://github.com/timothyjordan/reporig/issues/new/choose) before starting major architectural, schema, or workflow changes so we can agree on scope up front.
2. **Read architecture notes:** Check [.agents/references/architecture.md](.agents/references/architecture.md) before modifying `skills/reporig/`, `tests/`, or plugin manifests, and read [RELEASING.md](RELEASING.md) before touching release configuration.
3. **Create a focused branch:** Branch from `main` with a clear name such as `fix/audit-symlink-check` or `feat/add-rust-signal`.
4. **Write tests:** Add or update tests in `tests/` that verify expected behavior against specs rather than mirroring implementation details.
5. **Follow prose and commit conventions:**
   - Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `test:`) in commit messages and PR titles because `release-please` generates releases and `CHANGELOG.md` from them.
   - Use plain, direct English in docs, comments, commit messages, and PR descriptions. Do not use em dashes or spaced hyphens as sentence punctuation; use commas, colons, parentheses, or separate sentences instead.
   - Never commit secrets, `.env` files, or API keys.
6. **Open a pull request:** Fill out the PR template with step-by-step verification instructions and link any related GitHub issue.

## AI-assisted contributions

`reporig` is built for AI coding agents, and agent-assisted pull requests are welcome. You remain responsible for every line you submit: review generated diffs carefully, understand how the changes work, and verify them with tests before opening a pull request.

## Proposing a curated skill pack

Use the [Skill Pack Request](https://github.com/timothyjordan/reporig/issues/new?template=skill_pack_request.yml) issue form to suggest additions to `reporig`'s curated catalog. Curated packs must meet all of the following criteria:

- **Permissive open-source license:** Licensed under a permissive license such as MIT, Apache-2.0, BSD, or ISC (copyleft, ShareAlike, non-commercial, and unlicensed repositories are not eligible for curated defaults).
- **Vendor-neutral scope:** Focuses on portable engineering or craft practices rather than proprietary cloud deployment lock-in.
- **Active maintenance and clean format:** Valid `SKILL.md` frontmatter, clear trigger descriptions, and an actively maintained public repository.

## Licensing of contributions

`reporig` is licensed under the [Apache License 2.0](LICENSE). Under Section 5 of the Apache License 2.0, any contribution intentionally submitted for inclusion in this repository is licensed under the same Apache License 2.0 terms without requiring a separate contributor license agreement (CLA).
