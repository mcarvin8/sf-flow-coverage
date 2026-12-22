# Changelog

## [0.18.1](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.18.0...v0.18.1) (2026-12-22)


### Bug Fixes

* **drift:** ignore default screen field styles in Flow fingerprints ([#116](https://github.com/mcarvin8/sf-flow-coverage/issues/116)) ([050d533](https://github.com/mcarvin8/sf-flow-coverage/commit/050d53345ced318f0090dfb68bf1d0ddf3126b7d))

## [0.18.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.17.0...v0.18.0) (2026-12-13)


### Features

* export orgScaffoldReaders to scaffold tests from code with the org's metadata ([#113](https://github.com/mcarvin8/sf-flow-coverage/issues/113)) ([7c534db](https://github.com/mcarvin8/sf-flow-coverage/commit/7c534db2eb48cae708d3a0b679037dd425ccaf1a))

## [0.17.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.16.0...v0.17.0) (2026-12-13)


### Features

* export takeSnapshot to save a ledger snapshot from code ([#110](https://github.com/mcarvin8/sf-flow-coverage/issues/110)) ([685665a](https://github.com/mcarvin8/sf-flow-coverage/commit/685665ad52b4ed8743976a13e489d03aa8d6443e))

## [0.16.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.15.1...v0.16.0) (2026-12-13)


### Features

* draw a Flow as one test sees it with testCoverageDiagram ([#109](https://github.com/mcarvin8/sf-flow-coverage/issues/109)) ([12823e1](https://github.com/mcarvin8/sf-flow-coverage/commit/12823e1841700b47970fb2f0092a41e824162b44))
* read Flow coverage from deployment results with --deploy-result ([#105](https://github.com/mcarvin8/sf-flow-coverage/issues/105)) ([8fc2b99](https://github.com/mcarvin8/sf-flow-coverage/commit/8fc2b99600726d34c6b51061e3d16e0fd00e181d))
* read the Flows each Apex test method runs with getTestMethodCoverage ([#108](https://github.com/mcarvin8/sf-flow-coverage/issues/108)) ([fdc53d5](https://github.com/mcarvin8/sf-flow-coverage/commit/fdc53d512f5fa1a9fb5d16906a604911f0df04cb))
* **snapshot:** record who activated each Flow version, from the Setup Audit Trail ([#107](https://github.com/mcarvin8/sf-flow-coverage/issues/107)) ([4997e0f](https://github.com/mcarvin8/sf-flow-coverage/commit/4997e0fd5ad2cd46ce5ecd37646d7d9320ec0756))

## [0.15.1](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.15.0...v0.15.1) (2026-12-13)


### Bug Fixes

* measure coverage as Salesforce does and alert on untested new versions ([#103](https://github.com/mcarvin8/sf-flow-coverage/issues/103)) ([2a65ea6](https://github.com/mcarvin8/sf-flow-coverage/commit/2a65ea6192de8fb2254cf200b71603cd85aa9acb))

## [0.15.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.14.0...v0.15.0) (2026-12-13)


### Features

* **dashboard:** build an HTML dashboard of Flow coverage from the ledger ([#100](https://github.com/mcarvin8/sf-flow-coverage/issues/100)) ([36db14f](https://github.com/mcarvin8/sf-flow-coverage/commit/36db14f0e798d3e358218b483f42f14149e6ad37))
* **drift:** check whether an org runs the Flows in source ([#98](https://github.com/mcarvin8/sf-flow-coverage/issues/98)) ([a1c3e22](https://github.com/mcarvin8/sf-flow-coverage/commit/a1c3e228976ca790b5869e6c02b438abe602a715))
* **history:** alert on lost coverage and untested activations with --fail-on ([#99](https://github.com/mcarvin8/sf-flow-coverage/issues/99)) ([055510b](https://github.com/mcarvin8/sf-flow-coverage/commit/055510bf7f2c49f189e5a91b1d51b65419f6eb9a))
* **history:** show what changed between Flow coverage snapshots ([#95](https://github.com/mcarvin8/sf-flow-coverage/issues/95)) ([890dce8](https://github.com/mcarvin8/sf-flow-coverage/commit/890dce8524fbfbfbf3ee7ef8a8646b98094d5c60))
* **ledger:** publish the snapshot schema and a CI example that collects history ([#97](https://github.com/mcarvin8/sf-flow-coverage/issues/97)) ([2c5b0a4](https://github.com/mcarvin8/sf-flow-coverage/commit/2c5b0a49af7adc76d60eaa76eecbe330854e3989))

## [0.14.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.13.0...v0.14.0) (2026-12-13)


### Features

* **snapshot:** save Flow coverage snapshots to a ledger in the repository ([#93](https://github.com/mcarvin8/sf-flow-coverage/issues/93)) ([e184fc3](https://github.com/mcarvin8/sf-flow-coverage/commit/e184fc3e8e14d25cd3bd9f6e2c257709da451e12))

## [0.13.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.12.0...v0.13.0) (2026-12-01)


### Features

* **gate:** add --diagram-dir to write each coverage diagram to its own file ([#92](https://github.com/mcarvin8/sf-flow-coverage/issues/92)) ([e4b2882](https://github.com/mcarvin8/sf-flow-coverage/commit/e4b28829396380ce68785b76a374be02e54fac3c))
* **scaffold:** add --screen-flows to write a test plan for every active screen Flow ([#90](https://github.com/mcarvin8/sf-flow-coverage/issues/90)) ([aa94cba](https://github.com/mcarvin8/sf-flow-coverage/commit/aa94cba25d8373792814f1becf2e226f61cff35d))

## [0.12.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.11.0...v0.12.0) (2026-11-30)


### Features

* **gate:** draw coverage diagrams in the Markdown report ([#78](https://github.com/mcarvin8/sf-flow-coverage/issues/78)) ([76c9312](https://github.com/mcarvin8/sf-flow-coverage/commit/76c9312a4b776a36517a1e6630262c051f6c1150))


### Bug Fixes

* **gate:** draw path ends and the trigger in coverage diagrams ([#83](https://github.com/mcarvin8/sf-flow-coverage/issues/83)) ([35009b1](https://github.com/mcarvin8/sf-flow-coverage/commit/35009b1e0be8b3b984b37e2498ed465f6197e4d7))

## [0.11.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.10.0...v0.11.0) (2026-11-30)


### Features

* **scaffold:** write manual test plans for screen Flows ([#66](https://github.com/mcarvin8/sf-flow-coverage/issues/66)) ([7f661b0](https://github.com/mcarvin8/sf-flow-coverage/commit/7f661b0f5b7a6d280db3fbcb35180e18aeef60ed))

## [0.10.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.9.3...v0.10.0) (2026-11-30)


### Features

* show screen Flows in readiness and flag them for review in gate ([#63](https://github.com/mcarvin8/sf-flow-coverage/issues/63)) ([13fe9e4](https://github.com/mcarvin8/sf-flow-coverage/commit/13fe9e42a6f36dd502a6f755f0a0bf71fb66bccf))
* show what screen Flows call and check their subflows in gate ([#65](https://github.com/mcarvin8/sf-flow-coverage/issues/65)) ([994387b](https://github.com/mcarvin8/sf-flow-coverage/commit/994387b90a14eb0b16041892c5b33979ecd60733))

## [0.9.3](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.9.2...v0.9.3) (2026-11-23)


### Bug Fixes

* **readiness:** calculate Flow coverage the way Salesforce does ([#59](https://github.com/mcarvin8/sf-flow-coverage/issues/59)) ([2c90c35](https://github.com/mcarvin8/sf-flow-coverage/commit/2c90c35082366f2ed95f9244ba93e3aa162f6d62))

## [0.9.2](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.9.1...v0.9.2) (2026-11-23)


### Bug Fixes

* **skill:** cover deploy conflicts, expected errors, and the header ([#57](https://github.com/mcarvin8/sf-flow-coverage/issues/57)) ([a8c4871](https://github.com/mcarvin8/sf-flow-coverage/commit/a8c4871f762e672cd4cb2e3d8cb3f7572112dc3c))

## [0.9.1](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.9.0...v0.9.1) (2026-11-23)


### Bug Fixes

* keep the repo's maintenance skills out of skills CLI installs ([#55](https://github.com/mcarvin8/sf-flow-coverage/issues/55)) ([4f82620](https://github.com/mcarvin8/sf-flow-coverage/commit/4f82620f2dcb72236b05f2a68f58976e359456d4))

## [0.9.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.8.0...v0.9.0) (2026-11-23)


### Features

* add an agent skill that fixes the generated Flow tests ([#53](https://github.com/mcarvin8/sf-flow-coverage/issues/53)) ([3868850](https://github.com/mcarvin8/sf-flow-coverage/commit/3868850a7b471075b4df2f8b562af578ab410e5f))
* **scaffold:** list each generated test's TODOs in the JSON output ([#52](https://github.com/mcarvin8/sf-flow-coverage/issues/52)) ([213a39d](https://github.com/mcarvin8/sf-flow-coverage/commit/213a39d4ecf9f0302b2f2b6a7db5968751c0260b))


### Bug Fixes

* **scaffold:** stop asking to fill related fields that are always set ([#50](https://github.com/mcarvin8/sf-flow-coverage/issues/50)) ([0277685](https://github.com/mcarvin8/sf-flow-coverage/commit/0277685fdff1bd438f87097f0dd985858bb56e78))

## [0.8.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.7.0...v0.8.0) (2026-11-23)


### Features

* **scaffold:** describe the parents validation rules need filled, and explain scheduled Flow tests ([#48](https://github.com/mcarvin8/sf-flow-coverage/issues/48)) ([3bd1c83](https://github.com/mcarvin8/sf-flow-coverage/commit/3bd1c83c9fdfe4ebc8fe6ee0c9b920435a73087b))
* **scaffold:** explain approval resubmits in update tests of other Flows ([#42](https://github.com/mcarvin8/sf-flow-coverage/issues/42)) ([8289bd6](https://github.com/mcarvin8/sf-flow-coverage/commit/8289bd6d3b9d33f4af03a7fa7f749f2710e02890))
* **scaffold:** fill the lookups behind fields a Flow reads from input records ([#46](https://github.com/mcarvin8/sf-flow-coverage/issues/46)) ([dc4d043](https://github.com/mcarvin8/sf-flow-coverage/commit/dc4d043832e2458a77294ae1056de285f651db84))
* **scaffold:** give records the addresses their emails send to ([#44](https://github.com/mcarvin8/sf-flow-coverage/issues/44)) ([36dbad5](https://github.com/mcarvin8/sf-flow-coverage/commit/36dbad5494620635c797214e6155613ca63e92e8))
* **scaffold:** keep placeholder text out of Id and lookup fields ([#45](https://github.com/mcarvin8/sf-flow-coverage/issues/45)) ([f719270](https://github.com/mcarvin8/sf-flow-coverage/commit/f719270cd14de6673002c1c49927140c24c65aca))
* **scaffold:** pick a record type that allows the picklist values a test saves ([#47](https://github.com/mcarvin8/sf-flow-coverage/issues/47)) ([36a51dd](https://github.com/mcarvin8/sf-flow-coverage/commit/36a51ddddac8d3b07e224c97d9bb71212c9b83be))

## [0.7.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.6.0...v0.7.0) (2026-11-23)


### Features

* **scaffold:** explain approval submits that conflict with other automation ([#41](https://github.com/mcarvin8/sf-flow-coverage/issues/41)) ([5e6ce6b](https://github.com/mcarvin8/sf-flow-coverage/commit/5e6ce6b6e5351483cccd7beffde1b6eb2833c602))
* **scaffold:** give autolaunched Flow tests data that lets them run ([#38](https://github.com/mcarvin8/sf-flow-coverage/issues/38)) ([938ad3a](https://github.com/mcarvin8/sf-flow-coverage/commit/938ad3ac7ad992f31e1ecd1e41012a56a204217f))
* **scaffold:** report fields a Flow uses that the user cannot see ([#40](https://github.com/mcarvin8/sf-flow-coverage/issues/40)) ([6dbc7f7](https://github.com/mcarvin8/sf-flow-coverage/commit/6dbc7f7f46872126be2edc6501b0396d53c37b13))

## [0.6.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.5.0...v0.6.0) (2026-11-22)


### Features

* **scaffold:** fill group and role lookups and insert parents five levels deep ([#37](https://github.com/mcarvin8/sf-flow-coverage/issues/37)) ([5f2b09f](https://github.com/mcarvin8/sf-flow-coverage/commit/5f2b09f46f895e493881528fbf1a63ed4c13f723))
* **scaffold:** meet criteria that compare with labels, settings, and resources ([#35](https://github.com/mcarvin8/sf-flow-coverage/issues/35)) ([c24637f](https://github.com/mcarvin8/sf-flow-coverage/commit/c24637fc48d401b15e97e7a178e40417a72ba432))

## [0.5.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.4.2...v0.5.0) (2026-11-22)


### Features

* add markdown output and gate exclusions ([#31](https://github.com/mcarvin8/sf-flow-coverage/issues/31)) ([25d4abf](https://github.com/mcarvin8/sf-flow-coverage/commit/25d4abfe31b7be1aa0d2ffc4d6f3efcf0da99c2b))
* **gate:** compare element content with the org version ([#32](https://github.com/mcarvin8/sf-flow-coverage/issues/32)) ([f0c8231](https://github.com/mcarvin8/sf-flow-coverage/commit/f0c823179b626ebe5aaa7616ac9aec42be09fbf8))
* **scaffold:** meet field functions, CASE, and deeper related fields ([#33](https://github.com/mcarvin8/sf-flow-coverage/issues/33)) ([9e0347c](https://github.com/mcarvin8/sf-flow-coverage/commit/9e0347cdc25bf168b457c02f7b8641f5e3fca4ee))
* **scaffold:** meet lookup filters on standard lookups ([#29](https://github.com/mcarvin8/sf-flow-coverage/issues/29)) ([7a8e265](https://github.com/mcarvin8/sf-flow-coverage/commit/7a8e26512f0bd398c6e41391cd867e23371c6d0e))
* **scaffold:** meet required lookup filters ([#28](https://github.com/mcarvin8/sf-flow-coverage/issues/28)) ([afd9185](https://github.com/mcarvin8/sf-flow-coverage/commit/afd918552d648bb12b8728e7cb75944b0ef3fe1a))
* **scaffold:** meet the org's validation rules ([#26](https://github.com/mcarvin8/sf-flow-coverage/issues/26)) ([d4e4fa4](https://github.com/mcarvin8/sf-flow-coverage/commit/d4e4fa43f99f7f68325d76c693be41a06b9479bd))

## [0.4.2](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.4.1...v0.4.2) (2026-11-20)


### Bug Fixes

* **scaffold:** generate tests that pass in more real orgs ([#23](https://github.com/mcarvin8/sf-flow-coverage/issues/23)) ([04b114f](https://github.com/mcarvin8/sf-flow-coverage/commit/04b114f6930174166a22bb1118f36b0fd7411fbd))

## [0.4.1](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.4.0...v0.4.1) (2026-11-20)


### Bug Fixes

* **scaffold:** never assign fields a test can't write ([#21](https://github.com/mcarvin8/sf-flow-coverage/issues/21)) ([1cb7087](https://github.com/mcarvin8/sf-flow-coverage/commit/1cb70876381e0f513856b12b0085489468a1dbf2))

## [0.4.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.3.0...v0.4.0) (2026-11-20)


### Features

* list the Flow elements no test runs ([#14](https://github.com/mcarvin8/sf-flow-coverage/issues/14)) ([83fc31e](https://github.com/mcarvin8/sf-flow-coverage/commit/83fc31e48735ed4caebc60d992259adc0bd34eaf))
* point Process Builder processes toward migration ([#17](https://github.com/mcarvin8/sf-flow-coverage/issues/17)) ([7fab878](https://github.com/mcarvin8/sf-flow-coverage/commit/7fab8789d040de2bcb2aa2db23cee2d4390e5ee9))
* **readiness:** report the deploy-as-active setting ([#19](https://github.com/mcarvin8/sf-flow-coverage/issues/19)) ([998079e](https://github.com/mcarvin8/sf-flow-coverage/commit/998079e8cec269c50990804c64d8c1efef5facfd))
* **scaffold:** one condition engine for criteria, parents, and assertions ([#20](https://github.com/mcarvin8/sf-flow-coverage/issues/20)) ([20aa739](https://github.com/mcarvin8/sf-flow-coverage/commit/20aa739984ae13346a107e1c05b0c1c0cddc3ee7))
* **transform:** write Flow coverage as SonarQube, Cobertura, and lcov ([#16](https://github.com/mcarvin8/sf-flow-coverage/issues/16)) ([a7537fa](https://github.com/mcarvin8/sf-flow-coverage/commit/a7537fa979068a8079b42c57d665ed12f0c06eda))
* warn when the org has no Flow coverage at all ([#18](https://github.com/mcarvin8/sf-flow-coverage/issues/18)) ([ae438cc](https://github.com/mcarvin8/sf-flow-coverage/commit/ae438cce382bd1200505c06e21adc4dfcc4f94ae))

## [0.3.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.2.0...v0.3.0) (2026-11-20)


### Features

* **gate:** compare changed Flows with the org version via --content-check ([#9](https://github.com/mcarvin8/sf-flow-coverage/issues/9)) ([841c417](https://github.com/mcarvin8/sf-flow-coverage/commit/841c4170e361a0669727b851823ecfe4d00b9a0d))
* **gate:** fail Flows whose org version was likely deployed inactive ([#7](https://github.com/mcarvin8/sf-flow-coverage/issues/7)) ([5564801](https://github.com/mcarvin8/sf-flow-coverage/commit/55648016d9be109bdc853ef300d70d6c33bb117e))
* **scaffold:** assert what record-triggered Flows do ([#13](https://github.com/mcarvin8/sf-flow-coverage/issues/13)) ([9ef29b5](https://github.com/mcarvin8/sf-flow-coverage/commit/9ef29b5245b6f25d660005231b3e94907c32a2ed))
* **scaffold:** insert parent records for required and criteria lookups ([#12](https://github.com/mcarvin8/sf-flow-coverage/issues/12)) ([cc57296](https://github.com/mcarvin8/sf-flow-coverage/commit/cc57296d58439531b5f2f2963e2da02ddc158484))
* **scaffold:** meet comparison, string, and IsChanged entry criteria ([#10](https://github.com/mcarvin8/sf-flow-coverage/issues/10)) ([5451dbb](https://github.com/mcarvin8/sf-flow-coverage/commit/5451dbb66921d59ad00812ed18c060dfeb1c992e))
* **scaffold:** meet simple entry-criteria formulas ([#11](https://github.com/mcarvin8/sf-flow-coverage/issues/11)) ([1a5b8e4](https://github.com/mcarvin8/sf-flow-coverage/commit/1a5b8e4257462e51092077d9746dcc6ad3af1e9d))

## [0.2.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.1.0...v0.2.0) (2026-11-20)


### Features

* read git history with tsgit instead of the git binary ([#5](https://github.com/mcarvin8/sf-flow-coverage/issues/5)) ([cb61d75](https://github.com/mcarvin8/sf-flow-coverage/commit/cb61d75f9e188b49b7c4e1119bc55fff53db76a7))
* **scaffold:** fill fields for IsNull false entry criteria ([#3](https://github.com/mcarvin8/sf-flow-coverage/issues/3)) ([bac20b4](https://github.com/mcarvin8/sf-flow-coverage/commit/bac20b467760b1ca4b8b1ecb99cc675c4019cda1))

## [0.1.0](https://github.com/mcarvin8/sf-flow-coverage/compare/v0.0.1...v0.1.0) (2026-11-20)


### Features

* add flowcov readiness, gate and scaffold commands ([8346263](https://github.com/mcarvin8/sf-flow-coverage/commit/83462635c6a741dfc8091600e5de73c1caafc81a))
