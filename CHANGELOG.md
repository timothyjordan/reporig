# Changelog

## [0.1.2](https://github.com/timothyjordan/reporig/compare/v0.1.1...v0.1.2) (2026-11-14)


### Features

* **cli:** add brownfield apply flags, case normalization, and rollback (TJ-1961) ([24b73cb](https://github.com/timothyjordan/reporig/commit/24b73cb686938cf86183ed4660a5b77cf346ce0d))
* **cli:** add check-upgrades, draft-upgrades, and ack-upgrades subcommands (TJ-1965) ([da4e3b6](https://github.com/timothyjordan/reporig/commit/da4e3b6fd2281e96aa0f7bf91c8a525ab7287d04))
* **cli:** add profiles subcommand for listing, drafting, matching, and saving (TJ-1957) ([87d10c3](https://github.com/timothyjordan/reporig/commit/87d10c3d4da06fc332852931505add33fc2d8235))
* **engine:** add evaluatedUpgrades schema and deterministic upgrades engine (TJ-1965) ([b19896e](https://github.com/timothyjordan/reporig/commit/b19896ef07f8204166f7a4d14c4f5f1ba87cd70f))
* **engine:** add universal claude skills bridge and includeCliFallback (TJ-1967) ([843c766](https://github.com/timothyjordan/reporig/commit/843c766ddd88c777d404d25dfe09f378d65c9bcd))
* **engine:** check for reporig improvements on update (TJ-1965) ([242ec52](https://github.com/timothyjordan/reporig/commit/242ec52ab75fa72564febdd104c1626c726ec1da))
* **inspect:** detect full brownfield instruction and skill footprint (TJ-1961) ([430ede0](https://github.com/timothyjordan/reporig/commit/430ede045ed904186152ebcc0c08fbb88ea36760))
* **profiles:** add portable repo preference profile store and matcher (TJ-1957) ([07b4dcd](https://github.com/timothyjordan/reporig/commit/07b4dcd3128f734056605bfe2c86994baa1a9824))
* **renderer:** support reconciled non-managed header and CLAUDE.md replacement (TJ-1961) ([81b4bff](https://github.com/timothyjordan/reporig/commit/81b4bff049ac6dc589f27cf53619f1818720f01a))
* **reporig:** add brownfield repository setup compatibility (TJ-1961) ([2723cb0](https://github.com/timothyjordan/reporig/commit/2723cb099077d8b0fd2663371c719ff899c7d216))
* **reporig:** add saved repository preference profiles (TJ-1957) ([15d9964](https://github.com/timothyjordan/reporig/commit/15d9964607deca3d57b0c74d83576a0c929d8079))
* **skills:** add brownfield skill adoption, claude migration, and pruning (TJ-1961) ([814b9e5](https://github.com/timothyjordan/reporig/commit/814b9e551d39dc6818a652431571084654be3a62))


### Bug Fixes

* **cli:** activate claude bridge rollback and mirror edge cases (TJ-1967) ([7d8eb14](https://github.com/timothyjordan/reporig/commit/7d8eb145cffe14c3e16ef3460223b805973b154b))
* **reporig:** vendor only published pack skills and use universal harness layout (TJ-1967) ([86e121a](https://github.com/timothyjordan/reporig/commit/86e121af18537c86e785c6b887c2f28e0ba2f303))
* **skill:** scope --non-managed-header to apply commands in Core Rule 3 (TJ-1961) ([bdf772e](https://github.com/timothyjordan/reporig/commit/bdf772ed7a1b8269dcc1de2d01219080a92f5eaa))
* **skills:** vendor only published pack skills and preserve path filters (TJ-1967) ([4797432](https://github.com/timothyjordan/reporig/commit/4797432f769e44887a39ea2b05beb1f9c288494d))

## [0.1.1](https://github.com/timothyjordan/reporig/compare/v0.1.0...v0.1.1) (2026-11-13)


### Bug Fixes

* **reporig:** neutralize preset defaults, decouple testbotpro, and add opt-in local scan (TJ-1963) ([3d67f34](https://github.com/timothyjordan/reporig/commit/3d67f34b7a6a5b071d257e4401be2aa906dc6993))
