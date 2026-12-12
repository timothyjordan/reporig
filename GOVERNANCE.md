# Governance

This document describes how `timothyjordan/reporig` is maintained, how decisions are made, and how contributors can grow into maintainer roles.

## Current model

`reporig` currently uses a lightweight single-maintainer governance model appropriate for a `0.x` project.

- **Creator and lead maintainer:** Timothy Jordan (`@timothyjordan`)

## Roles

### Contributors

Anyone who participates in the project by reporting bugs, proposing features or curated skill packs, improving documentation, reviewing pull requests, or submitting code is a contributor.

### Maintainers

Maintainers hold commit and merge authority on `main`, manage releases via `release-please`, review security advisories, and curate the built-in skill catalog. Maintainers are listed in this document and in [.github/CODEOWNERS](.github/CODEOWNERS).

## Decision-making

1. **Routine changes:** Bug fixes, tests, and documentation improvements are reviewed in pull requests and merged once CI checks pass and a maintainer approves.
2. **Larger design changes:** Schema updates, workflow preset changes, and new CLI subcommands are discussed in GitHub Issues and documented in `docs/superpowers/specs/` before implementation.
3. **Final authority:** We aim for rough consensus in public issue and pull request threads. When consensus cannot be reached, the lead maintainer makes the final decision and documents the rationale in the thread.

## Curated skill catalog governance

Because `reporig` vendors third-party skills directly into target repositories, additions and removals in the curated catalog carry supply-chain and licensing responsibilities. Maintainers evaluate catalog entries on:

- Permissive open-source licensing (MIT, Apache-2.0, BSD, or ISC)
- Vendor-neutral technical value and clear, non-colliding `SKILL.md` triggers
- Upstream maintenance health and security hygiene

Maintainers may remove or retire a curated pack at any time if its license becomes incompatible, its upstream repository is abandoned or compromised, or a better-maintained alternative replaces it.

## Adding co-maintainers

As community participation grows, contributors who demonstrate sustained, thoughtful contributions, reliable code reviews, and alignment with the project's zero-trust workflow principles may be invited to become co-maintainers. Invitations are extended by existing maintainers, accepted publicly in an issue or pull request, and recorded in `GOVERNANCE.md` and `.github/CODEOWNERS`.

## Continuity and archival

If maintainers are no longer able to maintain `reporig` actively, they will either transfer maintainership to an active co-maintainer or clearly mark the repository as archived on GitHub. Because the codebase is licensed under [Apache License 2.0](LICENSE), anyone remains free to fork and continue development at any time.
