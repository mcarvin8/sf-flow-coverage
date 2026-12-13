# Backlog

Ideas for sf-flow-coverage, ordered by value within each section. Open an issue before starting anything large. Item numbers stay fixed because pull requests refer to them, so removed items leave gaps.

## Gaps found in live testing

### 1. Warn when coverage is missing entirely

Done: when results look like missing coverage (no active Flow covered in `readiness` and `transform`, an uncovered Flow in `gate`) and the org has no `FlowTestCoverage` rows at all, the commands warn that tests most likely ran without `--code-coverage` and name the fix.

### 2. Deeper version comparison in the gate

Done: `--content-check` compares each element's and resource's content, the start element, and Flow properties with the file at `--to`, and names the elements that changed. The Tooling API's JSON and the source XML are normalized the same way (key order, one-item lists, value types, nulls and false defaults, canvas positions, and the JSON's end elements and connectors to them) so matching versions don't warn.

### 3. Show the deploy-as-active setting in readiness

Done: `readiness` reads `FlowSettings.enableFlowDeployAsActiveEnabled` and `Organization.IsSandbox`, and says whether the org is working toward the setting or protecting it (or, in a sandbox, that the setting only applies to production).

## Scaffold: fewer TODOs

These items are done as far as they're worth taking in `scaffold`. What each one still leaves as a TODO is listed under [Not planned](#not-planned): an agent with the `flowcov-fix-tests` skill fills those in from the Flow's metadata.

### 4. More entry-criteria formulas

Done: entry criteria go through one condition engine: `AND`/`OR`/`NOT`/`IF`/`CASE`, comparisons with literals, other fields, `$User.Id`, and date functions, `$Record__Prior`, `TEXT`/`LEN`/`UPPER`/`LOWER`/`TRIM`/`VALUE` of a field, and fields up to five relationships away. See [Scaffold gaps left to the agent skill](#not-planned) for what it leaves as TODOs.

### 5. More filter operators

Done: every filter operator is handled, compared with a literal, another field, `$User.Id`, a constant or formula resource, `$Label`, a field of `$User`, `$Profile`, or `$Organization`, or a `$Setup` custom setting (the test inserts its org-wide default). See [Scaffold gaps left to the agent skill](#not-planned) for what it leaves as TODOs.

### 6. Deeper parent records

Done: required and `IsNull false` lookups get parent records up to five levels deep, polymorphic lookups use the running user or the first object a test can insert, `Profile` lookups use the running user's profile, `Group` and `UserRole` lookups get a record inserted in `System.runAs` (no mixed DML), and `RecordType` and `BusinessHours` lookups read what the org has. See [Scaffold gaps left to the agent skill](#not-planned) for what it leaves as TODOs.

### 7. Real assertions

Done: tests follow the Flow's elements and assert what it is certain to do: `$Record` fields, records it creates, output variables, and custom errors (with a second test that avoids the error). Decisions on formula resources, checkbox and picklist defaults, prior values, and empty lookups are decided. See [Scaffold gaps left to the agent skill](#not-planned) for what it leaves as TODOs.

## Generated tests in real orgs

Found by running generated tests in a large real org. Each one makes generated tests fail for reasons outside the Flow under test.

### 28. Run the generated tests in a real org again

Earlier runs in a large real org found items 16 to 24, the most useful fixes so far, and many of the failures left after them need a change in the org rather than in the test. Run `scaffold` and the generated tests there again on the current version, with the `flowcov-fix-tests` skill filling in TODOs, and sort what still fails into: failures the skill fixes, failures that need a change in the org, and failures that keep coming back and that neither fixes. Only the last group is worth building into `scaffold`, starting with the gaps under [Not planned](#not-planned) that it hits most often.

### 16. Report inaccessible fields

Done: `scaffold` collects the fields each Flow reads or writes (on `$Record`, record variables, Get Records results, and the records its elements filter, set, or query), describes any other objects they belong to, and warns about the fields the describe leaves out, which the running user can't see. The generated test lists them in a TODO at the top. The fix stays on the org side: a permission set that grants access, assigned to the user who runs tests.

### 17. Explain approval process conflicts

Done: when a record-triggered Flow submits its record for approval, `scaffold` reads the project's other active Flows and Process Builder processes, and the test gets a TODO naming any that submit the same object's records when they are created (and, for a create-and-update Flow, that the update test's insert already runs it on create). It doesn't work around the conflict: whether a new record should be submitted is the org's business rule. Not detected: approvals submitted by Apex triggers.

### 18. Realistic data for autolaunched Flows

Done for Flows started from a test (autolaunched and scheduled):

- Each text input gets its own placeholder (`'[inputName]'`), so no input holds another's and a Flow that splits one on another doesn't loop until the CPU limit.
- Delete Records elements that find records by filters get a matching record inserted first, comparing with the inputs the test passes; filters it can't meet become a TODO. Deletes with a fault path or an Id filter are left alone.
- Inputs a Send Email action sends to get `flowtest@example.com` (or the running user for `recipientId`), and so does the address field of an input record it sends to.

### 19. Approval conflicts in other Flows' tests

The update test of any Flow on an object fails with `ALREADY_IN_PROCESS` when other automation submits that object's records for approval both when they're created and when they're updated: the test's insert submits the record, and its update submits it again. Done: the update test of every record-triggered Flow on such an object gets a TODO naming that automation.

### 20. Email to record fields and email alerts

Record-triggered Flows fail with "0 recipients" when a Send Email action sends to a field of `$Record` that the test leaves empty, or when an email alert's recipients (defined in its `WorkflowAlert` metadata: email fields, users, roles) resolve to no one. Done: the test record gets `flowtest@example.com` in each field of `$Record` (or of a parent record) a Send Email action sends to, and in each email field an email alert sends to, with user lookups set to the running user. Alerts are read with the Metadata API (`WorkflowAlert`); an alert that also sends to a user, role, group, the owner, or fixed addresses is left alone. Update tests get the addresses on insert too. A field it can't fill gets a TODO.

### 21. Keep placeholder text out of Id fields

Done: the describe now records each object's Id and lookup fields (for objects it didn't cover, standard fields named like `Id` or `OwnerId` count). Criteria that compare one with text that isn't a record Id become a TODO instead of setting the text. A text input compared with an Id or lookup field whose target the describe didn't give gets `null` and a TODO instead of placeholder text. A text input the Flow assigns to a record variable's `Id` counts as that object's record Id, so the test inserts a record and passes its Id.

### 22. Query everything a Flow reads from input records

Done for fields read through a relationship (`input.Lookup__r.Field__c`): the test fills the lookups behind them with parent records it inserts (up to five deep), with a value in the field read, and `scaffold` describes the objects along the path. A path it can't fill gets a TODO.

### 23. Record types: picklist values and availability

Done for the record a test saves: the describe's record types (with `available` and the running user's default) are kept, and for objects with two or more record types the user can use and a restricted picklist, `scaffold` reads each record type's picklist values from the UI API. When the restricted picklist values a test saves aren't allowed by the default record type, the test sets a record type that allows them (on insert); when none does, or the criteria name a record type the user can't use, the test gets a TODO.

### 24. Validation rules that need parent records, and scheduled Flows on an object

- Done: a validation rule can require a lookup to be filled (for example "a parent project or milestone"). `scaffold` now describes the objects the rules' lookups point to (directly or through a relationship), reads their rules in turn, and the test fills the lookup with a parent record it inserts.
- Checked in a scratch org: a schedule-triggered Flow with an object, started from Apex with `Flow.Interview`, runs (active or draft) but always with an empty `$Record`, and `SObjectRowId` isn't an input it accepts. "Missing required input parameter: SObjectRowId" comes from an email alert inside the Flow, whose record Id input is `{!$Record.Id}`. A test can't set `$Record`, so the generated test's TODO says to move the logic to an autolaunched subflow that takes the record as an input, and test that instead. Nothing more to build here.

## Screen Flows

Screen Flows (`Flow` process type) don't count toward deploy-as-active coverage, so they deploy active with no tests. Apex can't start a Flow with screens, and Flow Test Mode doesn't support them, so the screens themselves can't get automated coverage. These items make the gap visible and cover the logic screen Flows call.

### 25. List screen Flows in readiness and gate

Done: `readiness` lists active screen Flows in their own table (`screenFlows` in `--json`), ranked by git churn, with a note saying how many there are and why no automated test covers them. `gate` gives a changed active screen Flow the result `REVIEW` instead of `SKIP`, with a note under the results; `REVIEW` doesn't fail the gate. Draft screen Flows are still skipped.

### 26. Coverage of what screen Flows call

Done: `readiness` reads each active screen Flow's content from the org (one Tooling API query per Flow) and lists, in the screen Flow table and in `--json` (`screenFlows[].callees`), the subflows it calls and whether a test runs each, the invocable Apex classes it calls with their line coverage (`ApexCodeCoverageAggregate`, report only), and its own Get, Create, Update, and Delete Records, decisions, and assignments, which no test can reach until they move into an autolaunched subflow. A note names the subflows with no test. `gate` checks the subflows a changed screen Flow calls and warns about untested ones; `--screen-flow-check fail` fails the screen Flow instead and `off` skips the check. Only direct callees are read. Possible next steps: follow subflows of subflows, and a minimum coverage for invocable Apex.

### 27. Manual test plans for screen Flows

Done: `scaffold --flow <screen Flow>` writes a Markdown checklist, `flow-test-plans/<Flow>.md` (or `--test-plan-dir`), instead of skipping the Flow. It has one section per path through its screens, decision outcomes (with their conditions), wait events, and fault paths, worked out from the Flow's metadata. Each loop body is followed once, and a path that returns to an earlier screen ends there. Up to 25 paths are listed, and up to 1,000 are counted.

### 32. Test plans for every screen Flow at once

Done: `scaffold --screen-flows` writes a test plan for every screen Flow whose project file has status `Active`, read from the files alone, so it needs no org. It combines with `--uncovered` (Apex tests and plans in one run) and `--flow`, keeps plans that already exist unless `--force` is given, and says so when the project has no active screen Flows. Not done: limiting the list to screen Flows active in the org, since `--target-org` falls back to the default org and would narrow the list without being asked.

## CI and reporting

### 8. `sf flowcov transform`

Done: writes SonarQube generic, Cobertura, and lcov reports, one line per element. Possible next steps: decision outcomes as branches (Cobertura `branch-rate`, lcov `BRDA`) if Salesforce ever reports which outcomes ran, and merging with Apex coverage reports into a single file.

### 9. Markdown output

Done: `readiness` and `gate` take `--output-format markdown` and print one Markdown document (tables, warnings as GitHub alerts) to standard output, for a pull request comment or `>> "$GITHUB_STEP_SUMMARY"`.

### 11. Gate exclusions

Done: `gate` skips Flows matched by a `.flowcovignore` file in the project directory or by `--exclude`, matching Flow API names or file paths, with the pattern (and its `# reason`) in the Reason column. `readiness` still counts every Flow, since Salesforce does.

### 29. Coverage diagram in the gate's Markdown output

Done: `gate --output-format markdown` draws each changed Flow that tests run only in part as a Mermaid flowchart of the org's version, in a collapsed `<details>` under the results, with each element marked ✅ (run by a test) or ❌ (not run) by icon and color, decision outcome and wait event labels on the arrows, and fault paths dotted. `--diagram all` draws every checked Flow and `--diagram off` none; the diagram is also in `--json` (`flows[].diagram`). It's built from the Flow content the gate already reads, so Flows tests run in part cost no extra query. Flows with more than 60 elements aren't drawn; the report lists their uncovered elements instead. Possible next steps: drawing the subflows a changed Flow calls, and showing which decision outcomes ran if Salesforce ever reports them.

### 30. One pull request comment per Flow

The CI example posts the gate's whole report, diagrams included, as one pull request comment. GitHub caps a comment at 65,536 characters, so a pull request that changes many Flows tests run only in part can produce a report too long to post; the job summary still has it. Do this when a real pull request hits the limit, not before: one comment keeps the verdict and its diagrams together.

- Done: `gate --diagram-dir <dir>` writes each drawn Flow to `<dir>/<Flow>.md` (with `diagramPath` in `--json`), with any `--output-format`, and the Markdown report then names the directory instead of drawing the diagrams.
- In the CI example, post each file as its own comment, keyed by Flow (`comment-tag: flow-coverage-<FlowName>`), so each push updates it.
- A Flow a later push no longer changes keeps its old comment, since nothing deletes it. Either delete those comments in the workflow or mark them out of date.

### 31. NUTs against a real org

Done: `npm run test:nuts:org` (`test/org-nuts`, its own Vitest config, left out of `npm run test:nuts` and the smoke test) creates a one-day scratch org from a Dev Hub, deploys `test/fixtures/org-project` (one Flow an Apex test covers in full, one in part, one not at all), runs that test with `--code-coverage`, checks `readiness`, `gate` (results, exit code, and the coverage diagram in JSON and Markdown), and `transform`, and deletes the org. The **Org NUTs** workflow runs it in one Linux job, weekly, by hand, and on pull requests labeled `org-nuts` (not Dependabot or forks), with the Dev Hub's auth URL in `TESTKIT_AUTH_URL`. Release pull requests get the label by hand, since release-please's token doesn't start workflows. Possible next steps: a Flow covered only on a latest inactive version, and `gate --from` with a git history in the fixture.

### 40. Coverage from a deployment result

A deployment that runs Apex tests doesn't save Flow coverage to FlowTestCoverage, but its result has it: `details.runTestResult.flowCoverage` lists every active Flow with its element count and the elements no test in that deployment ran, and `flowCoverageWarnings` has Salesforce's own warnings. `sf project deploy` prints neither.

Done: `gate` and `transform` take `--deploy-result <file>`, the `--json` output of `sf project deploy start` (or `validate`, `report`, `resume`, `quick`), and read coverage from it with no org login (`DeployResultCoverageSource`). With `--target-org` too, the gate still compares content and draws diagrams from the org. The result doesn't name the tests that ran each Flow or the version number. Open questions: how production enforces deploy-as-active during a deployment (Developer Edition, sandboxes, and scratch orgs don't enforce it, so only a check-only deployment to production can show what `flowCoverageWarnings` says), and whether `readiness` and `snapshot` should read deployment results too.

## Flow coverage ledger

An append-only history of what each org runs, kept in the customer's own repository: Salesforce deletes a Flow version's coverage when the Flow is saved, so it keeps no history. Every report reads the ledger; build them in this order.

### 33. Snapshot command

Done: `sf flowcov snapshot` writes `<ledger-dir>/<org ID>/<time>.json` (schema version 1, never overwritten, Flows sorted by name): every active Flow version including screen Flows, whether it counts, its coverage and covering tests, element counts only for covered versions, who last saved it and when (`LastModifiedBy.Name`, falling back to the user ID), a hash of its content fingerprint, org-wide coverage, `--trigger`, and the commit in `--project-dir`. Tested against a scratch org: the fixture's hashes match its source files.

### 34. Drift report

Hash each source `.flow-meta.xml` the same way as the snapshot, and compare with an org's latest snapshot: Flows whose active version isn't the content in git, Flows in git that aren't active in the org, and active Flows with no source file. Also compare two orgs' latest snapshots (UAT against production). Exits non-zero on drift with a flag, for CI.

Done: `sf flowcov drift` compares an org's latest snapshot with the Flow files in `--project-dir` (matches, differs, active with no source file, `Active` in source but not active in the org; Draft and Obsolete files and managed package Flows left out), or with another org's latest snapshot (`--compare-org-id`). `--fail-on-drift` exits with code 1, and `--output-format markdown` prints a report for a job summary. It reads only the ledger and source, so it needs no org login. Snapshots taken with `--no-fingerprints` can't be compared and say so.

### 35. Activation and coverage history reports

From consecutive snapshots of one org: when each Flow's active version changed and who saved it, coverage gained or lost per Flow (including coverage lost because a Flow was saved as a new version), and the org-wide percentage over time. Markdown output, like `readiness` and `gate`.

Started: `readSnapshots` reads one org's snapshots (refusing a newer schema version), and `diffSnapshots`/`diffLedger` turn consecutive snapshots into events: org-wide coverage changed, Flow activated or deactivated, active version changed (with who saved it and whether the content changed), coverage lost (and whether a new version caused it), coverage gained, and element coverage changed. Tested on a real six-snapshot ledger in `test/fixtures/ledger`. `sf flowcov history` prints those events for one org, newest first, in the terminal or as Markdown, reading only the ledger (no org login). Remaining: alerts built on the same events.

### 36. Snapshot index and query

A local SQLite or DuckDB index rebuilt from the ledger's JSON files, so reports, a dashboard, and an MCP server can query history without reading every file.


### 37. Ledger contract and collection

Done: `schemas/flow-ledger-snapshot.v1.json` (JSON Schema, shipped in the npm package and exported as `sf-flow-coverage/schemas/*`) and `docs/ledger.md` describe the ledger's layout, fields, content hash, and compatibility rules, so other tools can read and write it; tests validate every fixture snapshot against the schema. `fingerprintHashFromXml` hashes a source file the way snapshots hash the org's copy. `docs/ci/github-actions-snapshot.yml` snapshots each org daily, by hand, or when called from a deploy workflow, adds the org's history to the job summary, and commits the ledger.

### 38. Alerts

`--fail-on <event kinds>` on `history` (and later `drift`), so a CI job fails, or notifies, when coverage is lost, an untested Flow is activated, or an org drifts from git. The CI example posts the Markdown to Slack or Microsoft Teams through a webhook; built-in integrations can wait.

Done: `history --fail-on coverage-lost|coverage-dropped|untested-activation|version-changed|flow-activated|flow-deactivated` checks the latest change only (so an old event doesn't fail every run), exits with code 1, and lists the alerts as warnings, at the top of the Markdown, and in `--json` (`alerts`). `flow-activated` and `version-changed` events say when the Flow is `untested`, and `untested-activation` matches both, since a new active version starts with no coverage. The snapshot workflow example alerts after committing: `history --fail-on` and `drift --fail-on-drift`, a Slack message built from their `--json` when `SLACK_WEBHOOK_URL` is set, then a failed job. Possible next steps: Microsoft Teams in the example, and built-in notification commands if teams ask.

### 39. Dashboard

`sf flowcov dashboard --ledger-dir … --output-dir site/` writes a static HTML page from the ledger: each org's coverage over time, recent events, the latest drift, and each Flow's history. Published with GitHub Pages from the snapshot workflow, so there's still no server.

Done: `sf flowcov dashboard` writes one self-contained `index.html` (no external scripts or styles, light and dark mode) from every org in the ledger: coverage tiles with the change since the previous snapshot and the threshold, a step chart of coverage over time with the threshold line, a crosshair tooltip (also by keyboard) and the data as a table, recent changes, drift from `--project-dir` when it has Flow files (`--no-drift` to skip), and every active Flow with uncovered ones first. Its coverage is the percentage Salesforce checks (counting the latest inactive versions that have a test), as in `readiness`, `history`, and the `coverage-percent-changed` event. The snapshot workflow example keeps it as a build artifact and publishes it with GitHub Pages only when the repository variable `FLOWCOV_PUBLISH_DASHBOARD` is `true`, since Pages sites are public even from private repositories. Possible next steps: a per-Flow history page, and coverage by Flow type.
### 41. Who activated each Flow

Done: `snapshot` reads the Setup Audit Trail and records who last activated each active Flow version and when (`activatedAt`, `activatedBy`, and `activatedByDelegate` for "login as"). It matches each audit trail row to a version by unique name and version number. `flow-activated` and `version-changed` events carry it, `history` says it ("activated by Ada at 2026-12-13 01:52:15 UTC"), and the dashboard's Flow table has an Activated column. Salesforce keeps 180 days of audit trail and needs View Setup and Configuration to read it; without it, the snapshot warns and is saved without activations (`--no-activations` skips reading it). Possible next steps: who deactivated a Flow (its row is in the audit trail, but the Flow is no longer in the snapshot), and an alert when someone other than a configured CI user activates a Flow.

### 42. Coverage per test method

Done: `OrgCoverageSource.getTestMethodCoverage(classNames)` returns, for each method of the named Apex test classes, the Flows it ran and the elements it reached on its own, from FlowTestCoverage and FlowElementTestCoverage. Salesforce keeps coverage of older versions too, so only each Flow's active version (or latest, with none active) is listed. It's the base for a VS Code extension for Apex developers: a label above each test method naming the Flows it runs, and the Flow's diagram beside the test with each element marked as run by this test, by other tests, or by none. `testCoverageDiagram(graph, thisTest, allTests)` draws that three-state diagram: ✅ run by this test, 🔷 only by other tests, ❌ by none. Possible next step: naming the tests that reach each element in `gate`'s report.

## Smaller items

### 12. List uncovered elements

Done: `readiness` and `gate` list the elements no test ran, compared with the org version's content. `transform` (#8) builds on the same element coverage.

### 13. Process Builder notice

Done: `readiness` labels Process Builder processes (`Workflow`, `CustomEvent`, and `InvocableProcess` process types), counts them, and suggests migrating them with Migrate to Flow; `gate` warns on a changed process, and `scaffold`'s placeholder test says the same.

### 15. Flow Test Mode

When Flow Test Mode leaves beta, check whether its coverage can be queried or counts toward the deploy-as-active requirement. If so, add a second `CoverageSource` implementation. Don't generate Flow test metadata until then: it requires the beta in every target org.

## Not planned

Kept so the reasoning isn't lost if they come up again.

- **Scaffold gaps left to the agent skill.** `scaffold` leaves a TODO for each of these, and the `flowcov-fix-tests` skill fills them in from the Flow's metadata faster than `scaffold` could learn each case. Build one into `scaffold` only if a real-org run (#28) shows it failing often in a way the skill can't fix:
  - Entry criteria (#4): functions of functions (`LEN(TRIM({!$Record.Name}))`), functions of several fields, `TEXT()` of a number field compared with digits, related fields on users (`{!$Record.Owner.Name}`), and paths through the same object twice (`Account.Parent.Type`), since a test inserts one record per parent object.
  - Filters (#5): `$Permission`, which needs a permission set with the custom permission assigned (a change in the org), and variables, whose values the start element can't see.
  - Parent records (#6): required lookups that form a cycle (an object that requires another of its kind, or two objects that each require the other), which need an existing record or an optional lookup in the org; parents past five levels; and queues as owners, which also need a `QueueSobject` for the object (owner lookups use the running user instead).
  - Assertions (#7): steering a test down a branch it would otherwise skip (this needs the solver to work backwards through formula resources, and only raises element coverage, which doesn't count toward the threshold), asserting updates to related records, and following loops.
  - Test data (#18, #20, #23): record-triggered Flows that delete other records, Send Email actions that send to a record a Get Records element finds, email alerts that send to a contact lookup, and record types on parent and input records.
  - Input records (#22): a Flow that overwrites an input record with Get Records results that leave out a field it then reads. That's a problem in the Flow, not the test.
  - Test plans (#27): which record field values meet a decision's conditions, and screen Flows in `--uncovered`.

- **10. Native GitHub Action.** `@salesforce/core` logs with pino, which breaks inside a bundled, frozen GitHub Action. The plugin already runs in any CI that has the Salesforce CLI.
- **14. Core package.** Every useful result needs an authenticated org connection, which the CLI provides. Scripts that already have a connection can use the plugin's exported functions (`src/index.ts`); `OrgCoverageSource` only needs a Tooling API query function.
