# Changelog

## [0.1.5](https://github.com/timothyjordan/reporig/compare/v0.1.4...v0.1.5) (2026-12-30)


### Features

* add adversarial-zero-trust-pr preset and pr-green-then-test PR gate (TJ-2354) ([#41](https://github.com/timothyjordan/reporig/issues/41)) ([e17e143](https://github.com/timothyjordan/reporig/commit/e17e143b764b6e9a085e030845ed6ff542d99526))
* add slim and audit-managed modes, versioned audit rubric, and 4-way post-audit menu (TJ-2380) ([#46](https://github.com/timothyjordan/reporig/issues/46)) ([1222895](https://github.com/timothyjordan/reporig/commit/1222895af5b129e482bb319b8b248ddfc8a58355))
* add Update Mode advisory to migrate custom fix-until-green PR gates (TJ-2361) ([#43](https://github.com/timothyjordan/reporig/issues/43)) ([0d220da](https://github.com/timothyjordan/reporig/commit/0d220da209acbb47970f17ad42491f516deb6acd))
* **catalog:** add astral-sh/agent-plugins Tier 2 Python craft pack (TJ-2338) ([#44](https://github.com/timothyjordan/reporig/issues/44)) ([bc9d9d3](https://github.com/timothyjordan/reporig/commit/bc9d9d331124bdb00086e2236f4a94ddeae5368d))

## [0.1.4](https://github.com/timothyjordan/reporig/compare/v0.1.3...v0.1.4) (2026-12-13)


### Features

* add OSS license detection, compatibility warnings, and third-party notices (TJ-2277) ([#29](https://github.com/timothyjordan/reporig/issues/29)) ([a8c98f3](https://github.com/timothyjordan/reporig/commit/a8c98f32c685e178c08a4d36a5fa646d18934b02))
* add timothyjordan/testbotpro Tier 1 pack, AGENTS.md Rule 4 wiring, and Update Mode optional pack selector (TJ-2323) ([#38](https://github.com/timothyjordan/reporig/issues/38)) ([94213d9](https://github.com/timothyjordan/reporig/commit/94213d96ebb2c44a06ca1bc57ee5b6c29aa9c6bf))
* hide reporig-managed vendored skills from npx skills discovery (TJ-2245) ([#28](https://github.com/timothyjordan/reporig/issues/28)) ([3822bf6](https://github.com/timothyjordan/reporig/commit/3822bf6cb88266d93db790acfd7c2d005856b971))
* **linear-cli:** support project resource key files and /reporig update rollout ([#18](https://github.com/timothyjordan/reporig/issues/18)) ([c173821](https://github.com/timothyjordan/reporig/commit/c173821c22c79c975a02ce3d9d9284a972389111))
* **reporig:** add claudeBridge opt-out for native Claude Code AGENTS.md (TJ-2064) ([#25](https://github.com/timothyjordan/reporig/issues/25)) ([4b2637c](https://github.com/timothyjordan/reporig/commit/4b2637cb89a1ef2d9432bc50d1011f358cc9a846))
* **site,docs:** polish README and reporig.dev copy, sync catalog data, and add ALG endpoints (TJ-2227) ([723538f](https://github.com/timothyjordan/reporig/commit/723538fad894e4abb4d150f8f91af9879ea3a7b5))
* **site:** add pre-launch edge password gate and update hero headline (TJ-2015) ([#16](https://github.com/timothyjordan/reporig/issues/16)) ([44aa5df](https://github.com/timothyjordan/reporig/commit/44aa5dff72245a8a31088bb434d5a92d7cfc1928))
* **skill:** self-update vendored reporig and reload SKILL.md before Step 2 ([#19](https://github.com/timothyjordan/reporig/issues/19)) ([bc2f79d](https://github.com/timothyjordan/reporig/commit/bc2f79dc8b1b0086c89ddcde1fc016efb2d6ee7c))


### Bug Fixes

* **linear-cli:** match display names and validate UUIDs in resolveAssigneeId (TJ-2047) ([#22](https://github.com/timothyjordan/reporig/issues/22)) ([5b8cc37](https://github.com/timothyjordan/reporig/commit/5b8cc37376370d3f2a7c3cf09807a3553961a900))
* **linear-cli:** paginate projects query and add issue label support (TJ-1969) ([#21](https://github.com/timothyjordan/reporig/issues/21)) ([7e0928d](https://github.com/timothyjordan/reporig/commit/7e0928dfabc76783db9fdc5575ac9511db9a2fac))
* **linear-cli:** require --team on multi-team projects and namespace env vars (TJ-2019) ([#23](https://github.com/timothyjordan/reporig/issues/23)) ([2f5d3eb](https://github.com/timothyjordan/reporig/commit/2f5d3eba8f08dfe8d0bdfc50e407ce45a0be04c1))

## [0.1.3](https://github.com/timothyjordan/reporig/compare/v0.1.2...v0.1.3) (2026-11-20)


### Features

* **audit:** add deterministic three-tier context audit engine and CLI (TJ-1960) ([6c7d35e](https://github.com/timothyjordan/reporig/commit/6c7d35e7e7583cd546b97ff560fa0b3d4477b5bc))
* **catalog:** expand spine and two-tier neutral craft skills with rich defaults (TJ-1962) ([b928f57](https://github.com/timothyjordan/reporig/commit/b928f572724fdc70c1df377ee5d3ed4cba471f93))
* **cli:** add atomic tier-2/3 extraction flags and progressive disclosure upgrades (TJ-1960) ([e39fec7](https://github.com/timothyjordan/reporig/commit/e39fec7dcc70d40aed67ec161ab49a19e837a66b))
* enforce three-tier progressive disclosure for AGENTS.md (TJ-1960) ([b8708dd](https://github.com/timothyjordan/reporig/commit/b8708dd2e3bb2e3ae57c1041810f15e7003ffec7))
* expand curated spine and two-tier neutral craft skills catalog (TJ-1962) ([51232db](https://github.com/timothyjordan/reporig/commit/51232db9fcc0e155728b61ace975cec127d821ca))
* **inspect:** detect stackSignals and attribute subpack brownfield skills (TJ-1962) ([57e6b34](https://github.com/timothyjordan/reporig/commit/57e6b340cd4685bfb0715e24c5af3ddb057fbdbe))
* **renderer:** enforce tier-1 AGENTS.md budgets and context map (TJ-1960) ([e5812a4](https://github.com/timothyjordan/reporig/commit/e5812a42a1dbe76e0d397448f27e03da911f3ea6))
* **schema:** add selectedSkills filtering and spine stage conflict helpers (TJ-1962) ([618f642](https://github.com/timothyjordan/reporig/commit/618f6426ed312285c35a4e43dc704987e6da47ad))
* **site:** add reporig.dev landing page and local demo video pipeline (TJ-2013) ([#14](https://github.com/timothyjordan/reporig/issues/14)) ([1f620e9](https://github.com/timothyjordan/reporig/commit/1f620e94d96d60ca305f0da058acd4610845e790))
* **skill:** add /reporig-audit skill and multi-skill self-vendoring (TJ-1960) ([6eb61ca](https://github.com/timothyjordan/reporig/commit/6eb61ca395bc7a35678660d83bf724c0c6b26bd5))
* **skills:** support plugin/root-child layouts, selectedSkills, and URL clone dedup (TJ-1962) ([dbdbfeb](https://github.com/timothyjordan/reporig/commit/dbdbfeb39758e5babcbad41daf03b2d012fc926c))


### Bug Fixes

* **audit,cli:** harden pointer indexing, cursor globs, and scoped symlink guards (TJ-1960) ([6d5312e](https://github.com/timothyjordan/reporig/commit/6d5312e1b57c68649157ef2bc4f646d4e1539016))
* **audit:** ignore oversized SKILL.md bodies in upstream vendored packs (TJ-1982) ([#13](https://github.com/timothyjordan/reporig/issues/13)) ([a86a03f](https://github.com/timothyjordan/reporig/commit/a86a03f018ef2ba3211667b8c7fbe9ecdf3eb180))
* **release:** sync all version surfaces in release-please config (TJ-2014) ([#15](https://github.com/timothyjordan/reporig/issues/15)) ([871c6c2](https://github.com/timothyjordan/reporig/commit/871c6c2c2e1984103f93593cb2949bd9e8276f24))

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
