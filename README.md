# sf-flow-coverage

[![NPM](https://img.shields.io/npm/v/sf-flow-coverage.svg?label=sf-flow-coverage)](https://www.npmjs.com/package/sf-flow-coverage)
[![Downloads/week](https://img.shields.io/npm/dw/sf-flow-coverage.svg)](https://npmjs.org/package/sf-flow-coverage)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](https://raw.githubusercontent.com/mcarvin8/sf-flow-coverage/refs/heads/main/LICENSE.md)
[![codecov](https://codecov.io/gh/mcarvin8/sf-flow-coverage/graph/badge.svg?token=7R49P3RQ47)](https://codecov.io/gh/mcarvin8/sf-flow-coverage)
[![Mutation testing badge](https://img.shields.io/endpoint?style=flat&url=https%3A%2F%2Fbadge-api.stryker-mutator.io%2Fgithub.com%2Fmcarvin8%2Fsf-flow-coverage%2Fmain)](https://dashboard.stryker-mutator.io/reports/github.com/mcarvin8/sf-flow-coverage/main)

Flow test coverage for Salesforce: get your org ready to deploy Flows as active, keep every change covered, and keep the coverage history Salesforce deletes.

**Website: <https://mcarvin8.github.io/sf-flow-coverage/>**: [how Flow coverage is calculated](https://mcarvin8.github.io/sf-flow-coverage/coverage/) and [CI setup](https://mcarvin8.github.io/sf-flow-coverage/ci/).

Most production orgs deploy Flows as inactive and activate them by hand, because turning on **Deploy processes and flows as active** requires 75% Apex test coverage across every active autolaunched Flow and process, and few teams know how far they are from that bar. Once the setting is on, Salesforce only checks the org-wide total, so a single Flow with no tests can still go live.

Salesforce also keeps no history. It deletes a Flow version's test coverage as soon as someone saves the Flow, and nothing tells you whether production runs the Flows that are in git.

`sf-flow-coverage` covers the whole lifecycle:

| | Commands | What you get |
| --- | --- | --- |
| **Get ready** | `readiness`, `scaffold` | Org-wide coverage against the threshold, which Flows to cover first, starter Apex tests, and manual test plans for screen Flows |
| **Keep changes covered** | `gate` | A pull request check that every changed Flow has an Apex test, with a coverage diagram of what tests miss |
| **Track over time** | `snapshot`, `history`, `drift`, `dashboard` | A coverage ledger in your own repository, the history of every change with alerts, drift from git and between orgs, and an HTML dashboard |
| **Report** | `transform` | Flow coverage in SonarQube, Cobertura, and lcov, next to your Apex coverage |

It all runs from the Salesforce CLI and in CI. The history lives in your repository as plain JSON files, with no server.

<!-- TABLE OF CONTENTS -->
<details>
  <summary>Table of Contents</summary>

  - [Requirements](#requirements)
  - [Install](#install)
  - [Quick start](#quick-start)
  - [How coverage is measured](#how-coverage-is-measured)
  - [Readiness report](#readiness-report)
  - [Test scaffolding](#test-scaffolding)
  - [Pull request gate](#pull-request-gate)
  - [Track coverage over time](#track-coverage-over-time)
  - [Coverage reports](#coverage-reports)
  - [VS Code extension](#vs-code-extension)
  - [CLI Command Reference](#cli-command-reference)
  - [AI coding agent skill](#ai-coding-agent-skill)
  - [Programmatic API](#programmatic-api)
  - [Issues](#issues)
  - [License](#license)
</details>

## Requirements

- [Salesforce CLI](https://developer.salesforce.com/tools/salesforcecli)
- Node.js 22.22 or later
- An authenticated Salesforce org for `readiness`, `gate`, and `transform`. `scaffold` works without one, but with one it fills in required fields from the org.
- No `git` binary. Git history is read with [tsgit](https://github.com/scolladon/tsgit), a pure TypeScript git implementation. `gate --from` and the change counts in `readiness` still need to run inside a git repository checkout.

## Install

```bash
sf plugins install sf-flow-coverage@x.y.z
```

## Quick start

```bash
# Get ready: run Apex tests so the org's Flow coverage is current, then see the gap
sf apex run test --test-level RunLocalTests --code-coverage --wait 60 --target-org prod
sf flowcov readiness --target-org prod --since "6 months ago"
sf flowcov scaffold --uncovered --target-org prod      # starter Apex tests for every uncovered Flow

# Keep changes covered: in CI, after deploying the branch and running tests
sf flowcov gate --target-org ci-sandbox --from origin/main --to HEAD

# Track over time: after each deploy and on a schedule, then commit flow-ledger/
sf flowcov snapshot --target-org prod --trigger ci
sf flowcov history --fail-on coverage-lost --fail-on untested-activation
sf flowcov drift --fail-on-drift                        # does prod run what's in git?
sf flowcov dashboard                                    # writes flow-dashboard/index.html

# Report: Flow coverage in SonarQube, next to your Apex coverage
sf flowcov transform --target-org ci-sandbox --format sonar
```

[docs/ci](docs/ci) has GitHub Actions workflows to copy: the pull request gate, snapshots with alerts and a published dashboard, and a weekly readiness report. For the Apex side of SonarQube, see [Alongside Apex coverage](#alongside-apex-coverage).

## How coverage is measured

![Flow coverage = (C_active + C_latest) ÷ (C_active + C_latest + U_active) ≥ threshold (75%)](https://raw.githubusercontent.com/mcarvin8/sf-flow-coverage/main/docs/flow-coverage-formula.svg)

| Term | Counts |
| --- | --- |
| C<sub>active</sub> | Active versions an Apex test ran |
| C<sub>latest</sub> | Latest inactive versions an Apex test ran |
| U<sub>active</sub> | Active versions no Apex test ran |

Only counted process types are included (see below). Screen Flows, older inactive versions, and latest inactive versions no test ran are ignored, so they never lower the percentage. At or above the threshold, Flows can deploy as active.

For example, an org with 8 active Flows that have a test, 2 active Flows without one, and 1 latest inactive version that has a test is at (8 + 1) ÷ (8 + 1 + 2) = **81.8%**. Element coverage doesn't change this number: a Flow counts as covered once any test runs it.

- **What counts.** Active Flows with the process types Salesforce counts toward deploy-as-active: autolaunched Flows (including record-triggered, platform event and schedule-triggered Flows) and Process Builder processes. Screen Flows don't count.
- **How Salesforce calculates it.** The percentage counts Flows, not elements: a Flow counts once any Apex test runs it. Salesforce divides the Flow versions with coverage (active ones, and the latest inactive versions that have a test) by the active versions without coverage plus the versions with coverage ([Deploy Processes and Flows as Active](https://help.salesforce.com/s/articleView?id=platform.flow_distribute_deploy_active.htm&type=5)). `readiness` calculates it the same way, and shows the active-only figure too when they differ. Element coverage is reported to show what's still untested, but it doesn't count toward the threshold.
- **Which version a test runs.** Apex tests run a Flow's active version, or its latest version when none is active, so a Flow deployed inactive gets coverage on that inactive version. Saving changes to a Flow version deletes its coverage, so run the tests again after editing a Flow ([FlowTestCoverage](https://developer.salesforce.com/docs/atlas.en-us.api_tooling.meta/api_tooling/tooling_api_objects_flowtestcoverage.htm)).
- **The threshold.** Production sets the percentage in Setup > Process Automation Settings, next to "Deploy processes and flows as active". `readiness` uses 75% unless you pass `--threshold`, and says so.
- **Where it comes from.** Salesforce records which Flow versions each Apex test runs in the Tooling API `FlowTestCoverage` object when Apex tests run in the org. `readiness`, `gate`, and `transform` read it, so run your Apex tests before using them.
- **Run tests with `--code-coverage`.** Without `--code-coverage`, `sf apex run test` skips coverage and Salesforce records no Flow coverage. Deployments don't record it either, even ones that run Apex tests (`sf project deploy start --test-level RunSpecifiedTests`), and neither do check-only deployments (`sf project deploy validate`). When no Flow in the org has any coverage, `readiness`, `gate`, and `transform` warn that this is the likely cause instead of just reporting 0%.
- **Or read it from the deployment.** A deployment that runs Apex tests doesn't save Flow coverage, but its result does include it: every active Flow, with the elements no test in that deployment ran. Save the result with `sf project deploy start --json > deploy.json` and pass it to `gate` or `transform` with `--deploy-result`, which needs no org login. The result counts only the tests that deployment ran, and doesn't say which tests ran each Flow.
- **Only Apex counts.** Flow Builder tests and Flow Test Mode (Winter '27) don't count toward the requirement, so `scaffold` generates Apex tests, not Flow test metadata. The coverage source is pluggable, so if Salesforce starts counting Test Mode coverage it can be added without changing the commands.

## Readiness report

`sf flowcov readiness` reports the org-wide percentage against the threshold and how many more Flows need a test to reach it. Uncovered Flows are ranked by how often their source file changed in git (run it from your Salesforce DX repo, or pass `--project-dir`), so the Flows most likely to be deployed next are at the top. Covered Flows list the Apex test methods that run them, their element coverage, and the elements no test runs yet. Process Builder processes are labeled, with a suggestion to migrate them to Flows (Salesforce no longer supports Process Builder) rather than write tests for them.

Active screen Flows get their own list, ranked by changes the same way. They don't count toward the threshold, and no Apex test can run a Flow with screens (Flow Test Mode doesn't support them either), so nothing tests them automatically. The list shows how many need testing by hand, and for each one, what tests can reach: the subflows it calls and whether a test runs each, and the invocable Apex classes it calls with their line coverage. It also lists the logic in the screen Flow itself (Get, Create, Update, and Delete Records, decisions, and assignments). No test can reach that logic until it moves into an autolaunched subflow, which then counts toward the threshold and can be scaffolded. Reading what each screen Flow calls takes one Tooling API query per screen Flow.

It also reads whether **Deploy processes and flows as active** is already on and says what to do: turn it on once production is ready, or keep coverage up so deployments of active Flows keep working. The setting only affects production, so in a sandbox or scratch org the report points you to production instead.

Pass `--fail-if-not-ready` to exit with code 1 below the threshold. For CI, see [Markdown output](#markdown-output).

## Test scaffolding

`sf flowcov scaffold` reads each Flow's `.flow-meta.xml` from your project and writes `<Flow>_FlowTest.cls` to your default package directory's `main/default/classes` folder (or `--output-dir`).

| Flow type | Generated test |
| --- | --- |
| Record-triggered (create, update, delete) | Builds a record of the trigger object that meets the entry criteria, saves it, and asserts what the Flow does. |
| Autolaunched (no trigger) | Starts the Flow with `Flow.Interview.createInterview` and asserts the output variables it is certain to set. |
| Platform event | Publishes the event and delivers it with `Test.getEventBus().deliver()`. |
| Schedule-triggered | Starts the Flow directly, since Apex tests can't fire the schedule. |
| Process Builder | A placeholder test to fill in. |
| Screen Flow | A manual test plan instead of a test class (see below). |

Entry criteria are met whether they're filters or a formula, including related-record fields up to five relationships away, `$Record__Prior` in update tests, and `$Setup` custom settings. Each test asserts what the Flow is certain to do: the fields it sets, the records it creates, and the custom errors it raises.

With a target org (`--target-org` or your default org), the command also reads the org so the test's records can be saved:

- Required fields, and parent records for required lookups.
- Field values that keep active validation rules and required lookup filters from blocking the save.
- A record type that allows the test's restricted picklist values.
- A test address in each field an email sends to.
- A warning for each field the Flow uses that you can't see, and a TODO for approval processes other automation already submits the record to.

Without an org, only common standard objects get required fields.

Anything the command can't work out becomes a TODO, so expect some tests to fail until those are filled in. The command says how many TODOs each class has, and `--json` lists them, so a script or the [AI coding agent skill](#ai-coding-agent-skill) can work through them. Existing classes aren't overwritten unless you pass `--force`.

Apex tests can't run a screen Flow, so for one, `scaffold` writes a manual test plan instead: `flow-test-plans/<Flow>.md` (or `--test-plan-dir`), with one checklist per path through its screens, decision outcomes, and fault paths. `--uncovered` only includes Flows that count toward the requirement, so name screen Flows with `--flow`, or pass `--screen-flows` for a plan for every active screen Flow in the project. It reads the project's Flow files, so it needs no org, and it keeps plans that already exist unless you add `--force`.

For everything `scaffold` handles, see [How `sf flowcov scaffold` builds tests](https://github.com/mcarvin8/sf-flow-coverage/blob/main/docs/scaffold.md).

## Pull request gate

`sf flowcov gate` checks every active autolaunched Flow or process that changed between `--from` and `--to` and fails if no Apex test runs it. Add `--min-element-coverage` to also require a share of each Flow's elements to be covered. Drafts and other Flows that don't count are skipped. A changed screen Flow gets the result `REVIEW` instead: Apex tests can't run a Flow with screens, so the gate flags it for testing by hand without failing. It does check the subflows a changed screen Flow calls, which Apex tests can run, and warns about any without a test; `--screen-flow-check fail` fails the screen Flow instead, and `off` skips the check.

Coverage is read from the target org, so in CI:

1. Deploy the branch to a sandbox or scratch org.
2. Run Apex tests there with `sf apex run test --code-coverage`.
3. Run the gate against that org.

Or skip step 2: save the deployment result with `sf project deploy start --test-level RunLocalTests --json > deploy.json` and run `sf flowcov gate --deploy-result deploy.json --from origin/main`. The gate then reads the coverage the deployment's tests measured. Add `--target-org` too, to compare content and draw diagrams.

For a GitHub Actions workflow you can copy, see [docs/ci/github-actions-gate.yml](docs/ci/github-actions-gate.yml). It checks out full git history (the gate needs the merge base), runs the steps above in order, and posts the gate's report as a pull request comment and in the job summary. [docs/ci/github-actions-readiness.yml](docs/ci/github-actions-readiness.yml) runs a weekly `readiness` report against production.

The gate checks the Flow's active version in the org (or its latest version if none is active), and prints that version in the result. It fails a Flow when the org has no active version of it, or a newer inactive one: both usually mean the branch was deployed inactive. With `--from`, it also compares each changed Flow with the org's version, down to the content of each element, and warns (or, with `--content-check fail`, fails) when the branch wasn't deployed. The warning names the elements that differ, such as `changed: decisions:Is_Big`. A Flow that fails `--min-element-coverage` names the elements no test runs.

### Excluding Flows

To leave out Flows your team has chosen not to test yet, such as legacy Flows, add a `.flowcovignore` file to the project directory, or pass `--exclude`. Each line holds one pattern, with an optional `# reason` after it:

```text
# Deferred until the Q3 rewrite
Legacy_*
Close_Old_Cases  # replaced by Case_Closure next release
force-app/main/legacy/
```

A pattern without `/` matches Flow API names, ignoring case. A pattern with `/` matches file paths from the repository root, and a path ending in `/` matches everything under it. In patterns, `*` matches any characters except `/`, `**` matches any characters, and `?` matches one character. The gate skips an excluded Flow and gives the matching pattern as the reason. Exclusions only affect the gate: Salesforce still counts every active Flow toward the org-wide total.

## Markdown output

`readiness` and `gate` take `--output-format markdown`. With it, the report goes to standard output as one Markdown document, with its warnings included, so CI can post it as a pull request comment or add it to a GitHub Actions job summary:

```bash
sf flowcov gate --target-org ci-sandbox --from origin/main --output-format markdown >> "$GITHUB_STEP_SUMMARY"
```

The exit code is the same as with the default output, and `--json` takes precedence over both.

The gate's Markdown report also draws each changed Flow that tests run only in part as a Mermaid diagram, in a collapsed section under the results. Each element is marked ✅ when an Apex test runs it and ❌ when none does, so a reviewer can see which decision outcome or fault path still needs a test. GitHub renders the diagrams in pull request comments and job summaries. `--diagram all` draws every Flow the gate checks, and `--diagram off` none. Flows with more than 60 elements aren't drawn; the report lists their uncovered elements instead. The diagrams are also in the `diagram` field of the `--json` output. With `--diagram-dir <dir>`, each diagram is also written to `<dir>/<Flow>.md`, and the report says where they are instead of drawing them, which keeps a pull request comment short. Upload the directory as a CI artifact, or post each file as a comment of its own.

## Track coverage over time

Salesforce keeps no history of Flow coverage: it deletes a Flow version's coverage as soon as someone saves a change to it. `sf flowcov` keeps that history in your own repository, as a ledger of snapshots, and every report reads from it. Only `snapshot` talks to the org; `history`, `drift`, and `dashboard` read the ledger and your source, so they need no org login.

### Snapshots

`sf flowcov snapshot` writes one JSON file per run, `flow-ledger/<org ID>/<time>.json`, recording what the org runs at that moment:

- every active Flow version, including screen Flows, and whether it counts toward the deploy-as-active requirement
- its Apex test coverage, the elements tests ran, and the test methods that run it
- when, and by whom, it was last saved
- when, and by whom, it was activated, from the Setup Audit Trail
- a hash of its content
- the org-wide coverage, what started the run (`--trigger manual|ci|scheduled`), and the commit checked out in `--project-dir`

```bash
# After each deploy, and on a schedule, from CI:
sf flowcov snapshot --target-org prod --trigger ci
git add flow-ledger && git commit -m "chore: snapshot prod Flow coverage"
```

Snapshots are never overwritten, and Flows are sorted by name, so successive snapshots diff cleanly. The content hash is computed the same way from a source `.flow-meta.xml` file, so a Flow whose hash matches its source file is running what's in git. Element counts are recorded only for Flows a test runs, since Salesforce counts a version's elements only once a test runs it. Reading each Flow's content for its hash takes one Tooling API query per Flow; `--no-fingerprints` skips it.

Who activated a version, and when, comes from the org's Setup Audit Trail. It records a Flow activated by hand in Setup as well as one a deployment activated, so the history can show a change made in production outside CI: the name is a person rather than your integration user. Salesforce keeps 180 days of audit trail, and reading it needs the View Setup and Configuration permission; without it, the snapshot is saved without activations and warns. The name recorded is the user's name when the snapshot was taken, and when an admin was logged in as that user, their username too. `--no-activations` skips it.

### History and alerts

`sf flowcov history` lists what changed between each snapshot and the one before it, newest first: org-wide coverage going up or down, Flows activated or no longer active, a Flow's active version changing (who activated it and when, who saved it, and whether its content changed), coverage lost (including coverage Salesforce deleted because a Flow was saved), coverage gained, and tests running more or fewer of a Flow's elements.

```bash
sf flowcov history                                              # the ledger's only org
sf flowcov history --org-id 00D5g000000AbCdEAK --output-format markdown >> "$GITHUB_STEP_SUMMARY"
```

`--fail-on` turns the history into an alert: `history --fail-on coverage-lost --fail-on untested-activation` exits with code 1 when the latest change, between the two newest snapshots, lost a Flow's coverage or activated a Flow, or a new version of one, that no test runs. The other alerts are `coverage-dropped` (org-wide coverage went down), `version-changed`, `flow-activated`, and `flow-deactivated`. Only the latest change can alert, so run it right after taking a snapshot.

### Drift

`sf flowcov drift` checks whether an org runs what's in source: it compares the org's latest snapshot with the project's Flow files and lists each Flow that differs (such as a change made in the org, or a hotfix that was never committed), is active with no source file, or is `Active` in source but not active in the org. With `--compare-org-id`, it compares two orgs' latest snapshots instead, such as UAT with production. `--fail-on-drift` exits with code 1, for CI:

```bash
sf flowcov drift --fail-on-drift                                  # the ledger's only org against ./
sf flowcov drift --org-id 00D5g000000AbCdEAK --compare-org-id 00D7x000000XyZwEAA
```

### Dashboard

`sf flowcov dashboard` builds a single self-contained HTML page from every org in the ledger: each org's coverage against the deploy-as-active threshold, a chart of coverage over time, recent changes, drift from source, and every active Flow with its coverage and who last saved it. It loads nothing from elsewhere, so it can be opened from disk or kept as a CI build artifact. GitHub Pages sites are public, even from a private repository, unless your GitHub plan offers private Pages: the dashboard names every Flow and who last saved it. Publish it only where everyone who can reach it may see that.

The coverage percentage is the one Salesforce checks for deploy-as-active, the same as `readiness`: it counts the latest inactive versions that have a test.

### Collecting history in CI

A ledger is only as useful as its history, so take a snapshot on a schedule and after each deploy, and commit it. [docs/ci/github-actions-snapshot.yml](docs/ci/github-actions-snapshot.yml) is a GitHub Actions workflow to copy that does both for each org. Deploys don't record Flow coverage, even ones that run Apex tests, so after a deploy it runs the org's local tests with `--code-coverage` before the snapshot; otherwise every Flow the deploy changed would show as having lost coverage. It adds each org's history to the job summary, fails the job (and posts to Slack if you add a webhook) when a snapshot lost coverage, lowered it, activated an untested Flow, or found drift from the checked-out source, and keeps the dashboard as a build artifact. Publishing it with GitHub Pages is opt-in, with the repository variable `FLOWCOV_PUBLISH_DASHBOARD`.

The file format is a published contract, so other tools can read and write the ledger too: see [docs/ledger.md](docs/ledger.md) and the [JSON Schema](schemas/flow-ledger-snapshot.v1.json).

## Coverage reports

`sf flowcov transform` writes the org's Flow coverage as files other coverage tools read, so Flow coverage shows up next to Apex coverage in SonarQube, GitLab, Azure DevOps, or Codecov:

| `--format` | File | Read by |
| --- | --- | --- |
| `sonar` | `flow-coverage-sonar.xml` | SonarQube `sonar.coverageReportPaths` |
| `cobertura` | `flow-coverage-cobertura.xml` | GitLab, Azure DevOps, Codecov |
| `lcov` | `flow-coverage.info` | Codecov, Coveralls, most lcov tools |

Each executable element of a Flow becomes one line: the line of its `<name>` in the `.flow-meta.xml` file, covered when any Apex test ran it. A Flow's line coverage therefore equals its element coverage. Paths are relative to `--project-dir`. For SonarQube, the Flow files must be indexed (for example, `sonar.inclusions=**/*.cls,**/*.trigger,**/*.flow-meta.xml`) for their coverage to be imported.

The command warns when a Flow file's elements don't match the version the org covered, since the line numbers would then point at the wrong elements.

With `--deploy-result deploy.json`, the reports come from a deployment's own test run instead, with no org login: `sf project deploy start --test-level RunLocalTests --json > deploy.json`, then `sf flowcov transform --deploy-result deploy.json --format lcov`. Uncovered Flows get their lines too, since the deployment result counts every active Flow's elements.

### Alongside Apex coverage

Salesforce reports Flow coverage separately from Apex coverage: the code coverage JSON from `sf apex run test` has Apex classes and triggers only. For the Apex side, [apex-code-coverage-transformer](https://github.com/mcarvin8/apex-code-coverage-transformer) converts that JSON into the same formats. Run both and give your coverage tool both files:

```bash
sf apex run test --test-level RunLocalTests --code-coverage --result-format json --output-dir coverage --wait 60 --target-org ci-sandbox
sf acc-transformer transform -j coverage/test-result-codecoverage.json -r coverage/apex-coverage-sonar.xml -f sonar
sf flowcov transform --target-org ci-sandbox --format sonar   # writes coverage/flow-coverage-sonar.xml
```

Then list both reports, comma-separated, in `sonar-project.properties`:

```properties
sonar.coverageReportPaths=coverage/apex-coverage-sonar.xml,coverage/flow-coverage-sonar.xml
```

Codecov, GitLab, and Azure DevOps take several Cobertura or lcov files in the same way.

## VS Code extension

[SF Flow Coverage for VS Code](https://marketplace.visualstudio.com/items?itemName=mcarvin8.sf-flow-coverage-vscode) shows this plugin's coverage beside the Apex tests you're writing:

- Above each `@IsTest` method, the Flows it runs and how many of their elements.
- A Flow's diagram beside the test, with each element marked as run by this test, only by other tests, or by none.
- A sidebar with the org's readiness to deploy Flows as active and its Flows grouped by coverage.

It reads the same coverage as `sf flowcov readiness` through this package, so the numbers match. It needs the Salesforce CLI signed in to the org, not this plugin. Install it from the Extensions view by searching for **SF Flow Coverage**.

## CLI Command Reference

<!-- commands -->
* [`sf flowcov dashboard`](#sf-flowcov-dashboard)
* [`sf flowcov drift`](#sf-flowcov-drift)
* [`sf flowcov gate`](#sf-flowcov-gate)
* [`sf flowcov history`](#sf-flowcov-history)
* [`sf flowcov readiness`](#sf-flowcov-readiness)
* [`sf flowcov scaffold`](#sf-flowcov-scaffold)
* [`sf flowcov snapshot`](#sf-flowcov-snapshot)
* [`sf flowcov transform`](#sf-flowcov-transform)

## `sf flowcov dashboard`

Build an HTML dashboard of Flow coverage from the ledger.

```
USAGE
  $ sf flowcov dashboard [--json] [--flags-dir <value>] [-l <value>] [-r <value>] [-d <value>] [--drift] [--threshold
    <value>]

FLAGS
  -d, --project-dir=<value>  [default: .] Salesforce DX project whose Flow files each org is compared with.
  -l, --ledger-dir=<value>   [default: flow-ledger] Ledger folder that `sf flowcov snapshot` writes to.
  -r, --output-dir=<value>   [default: flow-dashboard] Folder the dashboard's index.html is written to.
      --[no-]drift           Compare each org's latest snapshot with the project's Flow files. On by default when the
                             project has Flow files.
      --threshold=<value>    [default: 75] Coverage percentage the org needs to deploy Flows as active, shown as a line
                             on each chart.

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Build an HTML dashboard of Flow coverage from the ledger.

  Writes a single self-contained page, `index.html` in --output-dir, from every org in the ledger: each org's current
  coverage against the deploy-as-active threshold and its change since the previous snapshot, a chart of coverage over
  time (with its data as a table), recent changes from the history, and every active Flow with its coverage, version,
  and who last saved it. Uncovered Flows are listed first.

  When --project-dir has Flow files, each org's latest snapshot is also compared with them, as `sf flowcov drift` does,
  and the page shows which Flows differ from source. Pass --no-drift to leave that out, for example when the ledger
  holds orgs that aren't deployed from this project.

  The page loads nothing from elsewhere, so it can be opened from disk or kept as a CI build artifact. GitHub Pages
  sites are public, even from a private repository, unless your GitHub plan offers private Pages: the dashboard names
  every Flow and who last saved it. Coverage is the percentage Salesforce checks for deploy-as-active, which counts the
  latest inactive versions that have a test. It reads only the ledger and the project's files, so it needs no org login.

EXAMPLES
  Build the dashboard from ./flow-ledger into ./flow-dashboard:

    $ sf flowcov dashboard

  Build it into ./site, without comparing with source:

    $ sf flowcov dashboard --output-dir site --no-drift
```

_See code: [src/commands/flowcov/dashboard.ts](https://github.com/mcarvin8/sf-flow-coverage/blob/main/src/commands/flowcov/dashboard.ts)_

## `sf flowcov drift`

Check whether an org runs the Flows in source, or the same Flows as another org, from the ledger.

```
USAGE
  $ sf flowcov drift [--json] [--flags-dir <value>] [-l <value>] [--org-id <value>] [-d <value>] [--compare-org-id
    <value>] [--fail-on-drift] [--output-format human|markdown]

FLAGS
  -d, --project-dir=<value>     [default: .] Salesforce DX project whose Flow files are compared with the org.
  -l, --ledger-dir=<value>      [default: flow-ledger] Ledger folder that `sf flowcov snapshot` writes to.
      --compare-org-id=<value>  ID of another org in the ledger to compare with, instead of the project's Flow files.
      --fail-on-drift           Exit with code 1 when a Flow differs or is active on only one side.
      --org-id=<value>          ID of the org to check, the name of its folder in the ledger. Needed when the ledger
                                holds more than one org.
      --output-format=<option>  [default: human] Format of the report printed to standard output.
                                <options: human|markdown>

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Check whether an org runs the Flows in source, or the same Flows as another org, from the ledger.

  Compares an org's latest snapshot in the ledger with the Flow files in --project-dir: each Flow either matches,
  differs (the org runs content that isn't in source, such as a change made in the org or a hotfix that was never
  committed), is active in the org with no source file, or is Active in a source file but not active in the org. Draft
  and Obsolete source files aren't expected to be active, and managed package Flows are left out, since they have no
  source in the project.

  With --compare-org-id, it compares the org's latest snapshot with another org's instead, such as UAT with production:
  Flows that differ, and Flows active in only one of them.

  Content is compared by the hash `sf flowcov snapshot` records, which is the same for a source file and the org version
  deployed from it, so it ignores canvas positions and other differences that don't change what the Flow does. A
  snapshot taken with --no-fingerprints has no hashes to compare. It reads only the ledger and the project's files, so
  it needs no org login. Pass --fail-on-drift to exit with code 1 when anything drifted, for CI.

EXAMPLES
  Check whether the ledger's only org runs what's in this project:

    $ sf flowcov drift

  Fail a CI job when production drifted from source:

    $ sf flowcov drift --org-id 00D5g000000AbCdEAK --fail-on-drift

  Compare UAT with production, as Markdown for a job summary:

    $ sf flowcov drift --org-id 00D5g000000AbCdEAK --compare-org-id 00D7x000000XyZwEAA --output-format markdown
```

_See code: [src/commands/flowcov/drift.ts](https://github.com/mcarvin8/sf-flow-coverage/blob/main/src/commands/flowcov/drift.ts)_

## `sf flowcov gate`

Require Apex test coverage for every Flow a pull request changes.

```
USAGE
  $ sf flowcov gate [--json] [--flags-dir <value>] [-o <value>] [--api-version <value>] [--deploy-result <value>]
    [--from <value> | --flow <value>...] [--to <value>] [-d <value>] [--min-element-coverage <value>] [--content-check
    warn|fail|off] [--screen-flow-check warn|fail|off] [--diagram uncovered|all|off] [--diagram-dir <value>] [--exclude
    <value>...] [--output-format human|markdown]

FLAGS
  -d, --project-dir=<value>           [default: .] Git repository to read changed Flows from.
  -o, --target-org=<value>            Username or alias of the target org.
      --api-version=<value>           Override the api version used for api requests made by this command
      --content-check=<option>        [default: warn] What to do when a changed Flow's content differs from the org's
                                      version.
                                      <options: warn|fail|off>
      --deploy-result=<value>         Deployment result to read Flow coverage from instead of the org: the --json output
                                      of `sf project deploy start`.
      --diagram=<option>              [default: uncovered] Which checked Flows to draw as coverage diagrams in the
                                      Markdown and JSON output.
                                      <options: uncovered|all|off>
      --diagram-dir=<value>           Directory to write each coverage diagram to, one Markdown file per Flow.
      --exclude=<value>...            Flow API name or file path pattern for a Flow the gate skips.
      --flow=<value>...               Flow API name to check. Use instead of --from to skip git.
      --from=<value>                  Git ref the pull request merges into (the gate compares from the merge base of
                                      this ref).
      --min-element-coverage=<value>  Minimum percentage of each Flow's elements that tests must run.
      --output-format=<option>        [default: human] Format of the report printed to standard output.
                                      <options: human|markdown>
      --screen-flow-check=<option>    [default: warn] What to do when a changed screen Flow calls a subflow no Apex test
                                      runs.
                                      <options: warn|fail|off>
      --to=<value>                    [default: HEAD] Git ref with the changes.

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Require Apex test coverage for every Flow a pull request changes.

  Salesforce only checks that the org-wide total stays at or above 75%, so a single Flow with no tests can still be
  deployed as active. This gate checks each changed Flow on its own: every active autolaunched Flow or process changed
  between --from and --to must be run by at least one Apex test, and optionally reach a minimum element coverage.

  Coverage is read from FlowTestCoverage in the target org. Deploy the branch to the target org and run Apex tests there
  with `sf apex run test --code-coverage` before running the gate. Without `--code-coverage`, Salesforce records no Flow
  coverage. When no Flow in the org has any coverage recorded, the command warns that the tests most likely ran without
  `--code-coverage`. Inactive Flows and other process types that don't count toward deploy-as-active are skipped. A
  changed active screen Flow gets the result REVIEW: screen Flows don't count, and Apex tests can't run a Flow with
  screens, so it needs testing by hand. REVIEW doesn't fail the gate. The gate does check the subflows a changed screen
  Flow calls, which Apex tests can run, and warns about any without a test (see --screen-flow-check).

  The gate also fails a Flow when the org has no active version of it, or when its active version is older than its
  latest version. Both usually mean the branch was deployed inactive, so the org's coverage doesn't belong to the
  version in the pull request.

  With --from, the gate also compares each changed Flow at --to with the org's version: its process type, start element
  and entry criteria, Flow properties such as the API version and label, and each element and resource: which ones exist
  and what each one contains, such as a decision's conditions or an assignment's values. Canvas positions and Flow
  Builder's own settings are ignored. A difference usually means the branch wasn't deployed to the org. By default this
  is a warning; use --content-check to fail instead, or to skip the comparison.

  To leave out Flows a team has chosen not to test yet, such as legacy Flows, list them in a `.flowcovignore` file in
  --project-dir or pass --exclude. Excluded Flows are skipped, with the pattern that matched them as the reason.
  Exclusions only affect the gate: Salesforce still counts every active Flow toward the org-wide total that `sf flowcov
  readiness` reports.

  For a Flow that tests run only in part, the --json output lists the elements no test runs, and a Flow that fails
  --min-element-coverage names them in its reason. With --output-format markdown, the report also draws each such Flow
  as a Mermaid diagram with every element marked as run by a test or not, which GitHub renders in pull request comments
  and job summaries (see --diagram).

  With --deploy-result, coverage comes from a deployment instead: pass the file saved from `sf project deploy start
  --json` (or `validate`, `report`, `resume`, or `quick`) for a deployment that ran Apex tests. Salesforce measures
  every active Flow's coverage from the tests a deployment runs and returns it in the result, but doesn't save it to
  FlowTestCoverage, so this is the only way to report it without running the tests again. It needs no org login. The
  result doesn't say which tests ran each Flow or each Flow's version number, and it only counts the tests that
  deployment ran. Salesforce's own Flow coverage warnings from the result are shown as warnings. Add --target-org as
  well to compare content (--content-check) and draw diagrams, which need the Flow's content from the org; without it,
  they're skipped.

  Exits with code 1 when any Flow fails.

EXAMPLES
  Check the Flows changed in a pull request:

    $ sf flowcov gate --target-org ci-sandbox --from origin/main --to HEAD

  Also require 60% element coverage per Flow:

    $ sf flowcov gate --target-org ci-sandbox --from origin/main --min-element-coverage 60

  Check them against the tests a deployment ran, saved with `sf project deploy start --json > deploy.json`:

    $ sf flowcov gate --deploy-result deploy.json --from origin/main

  Fail when the org runs a different version of a changed Flow than the branch:

    $ sf flowcov gate --target-org ci-sandbox --from origin/main --content-check fail

  Skip legacy Flows, and print the results as Markdown for a pull request comment or job summary:

    $ sf flowcov gate --target-org ci-sandbox --from origin/main --exclude "Legacy_*" --output-format markdown

  Draw a coverage diagram for every checked Flow in the Markdown report:

    $ sf flowcov gate --target-org ci-sandbox --from origin/main --output-format markdown --diagram all

  Write each coverage diagram to its own file instead of the Markdown report:

    $ sf flowcov gate --target-org ci-sandbox --from origin/main --diagram-dir coverage/diagrams

  Check named Flows without git:

    $ sf flowcov gate --target-org ci-sandbox --flow Account_After_Save --flow Close_Cases

FLAG DESCRIPTIONS
  --content-check=warn|fail|off  What to do when a changed Flow's content differs from the org's version.

    "warn" prints a warning, "fail" fails a Flow that would otherwise pass, and "off" skips the comparison (and its one
    Tooling API query per Flow). Only applies with --from.

  --diagram=uncovered|all|off  Which checked Flows to draw as coverage diagrams in the Markdown and JSON output.

    "uncovered" draws the Flows some Apex test runs but not every element of, "all" draws every Flow the gate checks
    against the org's coverage, and "off" draws none. Each diagram is a Mermaid flowchart of the org's version of the
    Flow, with each element marked ✅ (run by a test) or ❌ (not run by any test), in a collapsed section of the
    Markdown report and in the `diagram` field of the --json output. Flows with more than 60 elements aren't drawn; the
    report lists their uncovered elements instead. The human output doesn't show diagrams. Drawing reuses the Flow
    content the gate already reads, so it adds no Tooling API queries for Flows tests run only in part.

  --diagram-dir=<value>  Directory to write each coverage diagram to, one Markdown file per Flow.

    Writes each diagram --diagram draws to `<Flow>.md` in this directory, with the Flow's element coverage, and adds its
    path to the `diagramPath` field of the --json output. The Markdown report then says where the diagrams are instead
    of drawing them, which keeps it short enough for a pull request comment. Upload the directory as a CI artifact, or
    post each file as a comment of its own. Works with every --output-format. Files are overwritten; other files in the
    directory are left alone.

  --exclude=<value>...  Flow API name or file path pattern for a Flow the gate skips.

    A pattern without "/" matches Flow API names, ignoring case; a pattern with "/" matches file paths from the
    repository root. "*" matches any characters except "/", "**" matches any characters, and "?" matches one character.
    A path ending in "/" matches everything under it. Patterns add to those in .flowcovignore, which lists one pattern
    per line with an optional "# reason" after it:

    # Deferred until the Q3 rewrite
    Legacy_*
    Close_Old_Cases  # replaced by Case_Closure next release
    force-app/main/legacy/

  --output-format=human|markdown  Format of the report printed to standard output.

    "human" prints tables and warnings to the terminal. "markdown" prints the results as one Markdown document, warnings
    included, for a pull request comment or a GitHub Actions job summary. Redirect it to a file, for example `>>
    "$GITHUB_STEP_SUMMARY"`. --json takes precedence over both.

  --screen-flow-check=warn|fail|off  What to do when a changed screen Flow calls a subflow no Apex test runs.

    Apex tests can't run a screen Flow, but they can run the autolaunched subflows it calls. The gate reads each changed
    screen Flow's active version in the org (one Tooling API query per Flow) and checks those subflows. "warn" adds a
    warning to the screen Flow's REVIEW result, "fail" fails the screen Flow instead, and "off" skips the check and its
    queries. The --json output also lists the invocable Apex classes each screen Flow calls, with their line coverage.
```

_See code: [src/commands/flowcov/gate.ts](https://github.com/mcarvin8/sf-flow-coverage/blob/main/src/commands/flowcov/gate.ts)_

## `sf flowcov history`

Show what changed in an org's Flows and their coverage, from the snapshots in a ledger.

```
USAGE
  $ sf flowcov history [--json] [--flags-dir <value>] [-l <value>] [--org-id <value>] [--fail-on
    coverage-lost|coverage-dropped|untested-activation|version-changed|flow-activated|flow-deactivated...]
    [--output-format human|markdown]

FLAGS
  -l, --ledger-dir=<value>      [default: flow-ledger] Ledger folder that `sf flowcov snapshot` writes to.
      --fail-on=<option>...     Exit with code 1 when the latest change matches this alert.
                                <options: coverage-lost|coverage-dropped|untested-activation|version-changed|flow-activa
                                ted|flow-deactivated>
      --org-id=<value>          ID of the org to show, the name of its folder in the ledger. Needed when the ledger
                                holds more than one org.
      --output-format=<option>  [default: human] Format of the history printed to standard output.
                                <options: human|markdown>

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Show what changed in an org's Flows and their coverage, from the snapshots in a ledger.

  Reads the snapshots `sf flowcov snapshot` saved for one org and compares each one with the one before it, newest
  change first: org-wide coverage going up or down, Flows activated or no longer active, a Flow's active version
  changing (who saved it, and whether its content changed), coverage lost (including coverage Salesforce deleted because
  a Flow was saved as a new version), coverage gained, and tests running more or fewer of a Flow's elements.

  It reads only the ledger, so it needs no org login, and works on a ledger committed to git in CI. It shows the
  ledger's only org, or the one named with --org-id when the ledger holds several. --output-format markdown prints the
  history as Markdown for a pull request comment or a GitHub Actions job summary.

EXAMPLES
  Show the history of the only org in ./flow-ledger:

    $ sf flowcov history

  Show one org's history from another ledger folder:

    $ sf flowcov history --ledger-dir ledger --org-id 00D5g000000AbCdEAK

  Fail a CI job when the latest snapshot lost coverage or activated an untested Flow:

    $ sf flowcov history --fail-on coverage-lost --fail-on untested-activation

  Add the history to a GitHub Actions job summary:

    $ sf flowcov history --output-format markdown >> "$GITHUB_STEP_SUMMARY"

FLAG DESCRIPTIONS
  --fail-on=coverage-lost|coverage-dropped|untested-activation|version-changed|flow-activated|flow-deactivated...

    Exit with code 1 when the latest change matches this alert.

    Checks only the latest change, between the two newest snapshots, so an old event doesn't fail every run after it:
    run it right after taking a snapshot. "coverage-lost" is a Flow no Apex test runs any more, including one saved as a
    new version, which Salesforce deletes coverage for. "coverage-dropped" is org-wide coverage going down.
    "untested-activation" is a Flow that counts toward deploy-as-active becoming active, or getting a new active
    version, with no Apex test running it. "version-changed", "flow-activated", and "flow-deactivated" match every
    change of that kind. Matching events are listed as warnings, at the top of the Markdown report, and in the "alerts"
    field of the --json output. With fewer than two snapshots, nothing can match.
```

_See code: [src/commands/flowcov/history.ts](https://github.com/mcarvin8/sf-flow-coverage/blob/main/src/commands/flowcov/history.ts)_

## `sf flowcov readiness`

Report how close the org is to the coverage needed to deploy Flows as active.

```
USAGE
  $ sf flowcov readiness -o <value> [--json] [--flags-dir <value>] [--api-version <value>] [-d <value>] [--since
    <value>] [--threshold <value>] [--fail-if-not-ready] [--output-format human|markdown]

FLAGS
  -d, --project-dir=<value>     [default: .] Git repository used to rank uncovered Flows by how often they change.
  -o, --target-org=<value>      (required) Username or alias of the target org. Not required if the `target-org`
                                configuration variable is already set.
      --api-version=<value>     Override the api version used for api requests made by this command
      --fail-if-not-ready       Exit with code 1 when the org is below the threshold.
      --output-format=<option>  [default: human] Format of the report printed to standard output.
                                <options: human|markdown>
      --since=<value>           Only count commits after this date: a date (2026-01-31) or "<n> days|weeks|months|years
                                ago".
      --threshold=<value>       Coverage percentage the org must reach. Default: 75.

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Report how close the org is to the coverage needed to deploy Flows as active.

  Before you can turn on "Deploy processes and flows as active", Salesforce requires a percentage of active autolaunched
  Flows and processes to be run by at least one Apex test. Production sets that percentage in Process Automation
  Settings; this command uses 75% unless you pass --threshold. A Flow counts once any test runs it, however many of its
  elements run. Salesforce also counts the latest inactive versions that have a test, and this command does the same. It
  reads FlowTestCoverage from the target org, reports the org-wide percentage against the threshold, and lists the
  uncovered Flows (ranked by how often they change in git) and, for each covered Flow, the Apex tests that run it and
  the elements no test runs yet. Listing those elements takes one Tooling API query per partly covered Flow. Process
  Builder processes are labeled and counted, with a suggestion to migrate them to Flows, since Salesforce no longer
  supports Process Builder. Active screen Flows are listed separately, ranked the same way: they don't count toward the
  threshold, and Apex tests can't run a Flow with screens, so they need testing by hand. For each one, the report lists
  what tests can reach: the subflows it calls and whether a test runs each, and the invocable Apex classes it calls with
  their line coverage. It also lists the logic in the screen Flow itself (Get, Create, Update, and Delete Records,
  decisions, and assignments) that no test can reach until it moves into an autolaunched subflow. Reading these takes
  one Tooling API query per screen Flow.

  FlowTestCoverage is filled in when Apex tests run in the org. Run your Apex tests first with coverage turned on (for
  example, `sf apex run test --test-level RunLocalTests --code-coverage --wait 60`) so the report is current. Without
  `--code-coverage`, Salesforce records no Flow coverage. When no Flow in the org has any coverage recorded, the command
  warns that the tests most likely ran without `--code-coverage`.

  The report also says whether "Deploy processes and flows as active" is already on, and what that means: turn it on
  once the org is ready, or keep coverage up so deployments of active Flows keep working. The setting only affects
  production; in a sandbox or scratch org the report says so.

EXAMPLES
  Report readiness for the default org:

    $ sf flowcov readiness

  Rank uncovered Flows by changes in the last 6 months:

    $ sf flowcov readiness --target-org prod --since "6 months ago"

  Fail a CI job unless the org is at or above 75%:

    $ sf flowcov readiness --target-org prod --fail-if-not-ready

  Save the report as JSON:

    $ sf flowcov readiness --target-org prod --json > readiness.json

  Save the report as Markdown:

    $ sf flowcov readiness --target-org prod --output-format markdown > readiness.md

  Add the report to a GitHub Actions job summary:

    $ sf flowcov readiness --target-org prod --output-format markdown >> "$GITHUB_STEP_SUMMARY"

FLAG DESCRIPTIONS
  --output-format=human|markdown  Format of the report printed to standard output.

    "human" prints tables and warnings to the terminal. "markdown" prints the report as one Markdown document, warnings
    included, for a pull request comment or a GitHub Actions job summary. Redirect it to a file, for example `>>
    "$GITHUB_STEP_SUMMARY"`. --json takes precedence over both.

  --threshold=<value>  Coverage percentage the org must reach. Default: 75.

    Production sets the percentage Salesforce requires in Setup > Process Automation Settings, next to "Deploy processes
    and flows as active". Pass that number; without it, the report uses 75% and says so.
```

_See code: [src/commands/flowcov/readiness.ts](https://github.com/mcarvin8/sf-flow-coverage/blob/main/src/commands/flowcov/readiness.ts)_

## `sf flowcov scaffold`

Generate starter Apex tests for Flows.

```
USAGE
  $ sf flowcov scaffold [--json] [--flags-dir <value>] [-f <value>...] [--uncovered] [--screen-flows] [-o <value>]
    [--api-version <value>] [-d <value>] [-r <value>] [--test-plan-dir <value>] [--force] [--dry-run]

FLAGS
  -d, --project-dir=<value>    [default: .] Salesforce DX project to read Flow metadata from.
  -f, --flow=<value>...        Flow API name to generate a test for.
  -o, --target-org=<value>     Org used to find uncovered Flows (--uncovered) and to describe objects so generated
                               records set their required fields.
  -r, --output-dir=<value>     Directory to write test classes to. Defaults to the default package directory's
                               main/default/classes.
      --api-version=<value>    Override the api version used for api requests made by this command
      --dry-run                Show what would be generated without writing files.
      --force                  Overwrite test classes and test plans that already exist.
      --screen-flows           Write a manual test plan for every active screen Flow in the project.
      --test-plan-dir=<value>  Directory to write manual test plans for screen Flows to. Defaults to flow-test-plans in
                               --project-dir.
      --uncovered              Generate tests for every active Flow in the target org that no Apex test runs.

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Generate starter Apex tests for Flows.

  Reads each Flow's metadata file from the project and writes an Apex test class named `<Flow>_FlowTest` that runs it:
  record-triggered Flows get a record built from the trigger object and entry criteria, autolaunched Flows are started
  with Flow.Interview and their input variables, and platform event Flows publish the event. When a target org is
  available (--target-org or a default org), the command describes each object the test creates and fills in its
  required fields, the fields the entry criteria need, and parent records (and their parents) for required lookups. It
  also reads each object's active validation rules: a record the test saves (the triggering record on insert and on
  update, parents, and input records) gets the field values that keep a rule from blocking it, and a rule it can't avoid
  gets a TODO that names it. Required lookup filters (on standard and custom lookups) are met the same way: a parent
  record the test inserts gets the field values the filter needs. The describe only shows fields you can see, so the
  command warns about each field a Flow uses that is missing from it, and lists them at the top of the test: if the user
  who runs tests can't see them either, the Flow can fail with "fields being inaccessible" until a permission set grants
  access.

  Entry criteria are read as one condition, whether they are filters (with AND, OR, or custom logic) or a formula. The
  command meets one branch of an OR, and handles comparisons with literals, other fields, `$User.Id`, and `TODAY()`;
  `$Record__Prior` values in update tests; and fields on related records, which it sets on the parent record it inserts.

  For record-triggered Flows, the command follows the Flow's elements for the record the test creates, deciding each
  decision the record settles (including formula resources, and lookups on data the test doesn't create, which find
  nothing in an Apex test). It asserts the fields the Flow is certain to set and the records it is certain to create.
  When the Flow is certain to stop the save with a custom error, the test expects that error, and a second test sets the
  fields that avoid it. For autolaunched Flows, it asserts output variables the Flow is certain to set. What the Flow
  does only on a decision outcome the command can't predict gets commented-out assertions. The generated tests have
  TODOs for anything the command can't fill in. The output gives each class's TODO count, and --json lists every TODO
  with its test method and kind.

  Only Apex tests count toward deploying Flows as active, so this command generates Apex, not Flow Builder tests.

  Apex tests can't run a screen Flow. For one, the command writes a manual test plan instead: a Markdown checklist,
  `<Flow>.md` in --test-plan-dir, with one section per path through the Flow's screens, decision outcomes (with their
  conditions), wait events, and fault paths, for a tester to click through. Each loop's items are followed once, and a
  Flow with more than 25 paths lists the first 25 and says how many more there are. --uncovered doesn't include screen
  Flows, since they don't count toward the requirement. Name them with --flow, or use --screen-flows for a plan for
  every active screen Flow in the project.

EXAMPLES
  Generate a test for one Flow:

    $ sf flowcov scaffold --flow Account_After_Save

  Generate tests for every active Flow the org has no coverage for:

    $ sf flowcov scaffold --uncovered --target-org prod

  Write a manual test plan for a screen Flow:

    $ sf flowcov scaffold --flow Case_Intake_Screen

  Write a manual test plan for every active screen Flow in the project:

    $ sf flowcov scaffold --screen-flows

  Generate tests for uncovered Flows and test plans for all screen Flows:

    $ sf flowcov scaffold --uncovered --screen-flows --target-org prod

  Preview without writing files:

    $ sf flowcov scaffold --flow Account_After_Save --dry-run

FLAG DESCRIPTIONS
  --screen-flows  Write a manual test plan for every active screen Flow in the project.

    Finds the screen Flows in the project's Flow metadata files whose status is Active, so it needs no org. Drafts and
    inactive versions are left out. Combine it with --uncovered to generate Apex tests and test plans in one run, or
    with --flow to add other Flows. A plan that already exists is kept, since a tester may have checked items off,
    unless you pass --force.
```

_See code: [src/commands/flowcov/scaffold.ts](https://github.com/mcarvin8/sf-flow-coverage/blob/main/src/commands/flowcov/scaffold.ts)_

## `sf flowcov snapshot`

Save a snapshot of the org's active Flows and their coverage to a ledger folder in your repository.

```
USAGE
  $ sf flowcov snapshot -o <value> [--json] [--flags-dir <value>] [--api-version <value>] [-l <value>] [-d <value>]
    [--trigger manual|ci|scheduled] [--fingerprints] [--activations]

FLAGS
  -d, --project-dir=<value>  [default: .] Git repository whose checked-out commit is recorded in the snapshot.
  -l, --ledger-dir=<value>   [default: flow-ledger] Folder the snapshot is written to, under a subfolder named for the
                             org ID.
  -o, --target-org=<value>   (required) Username or alias of the target org. Not required if the `target-org`
                             configuration variable is already set.
      --[no-]activations     Read who activated each Flow version, and when, from the Setup Audit Trail.
      --api-version=<value>  Override the api version used for api requests made by this command
      --[no-]fingerprints    Read each Flow's content to record its hash. Takes one Tooling API query per Flow.
      --trigger=<option>     [default: manual] What started this snapshot: a person (manual), a deploy pipeline (ci), or
                             a schedule (scheduled).
                             <options: manual|ci|scheduled>

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Save a snapshot of the org's active Flows and their coverage to a ledger folder in your repository.

  Writes one JSON file per run to `<ledger-dir>/<org ID>/<time>.json`, recording what the org runs right now: every
  active Flow version, whether it counts toward the deploy-as-active requirement, its Apex test coverage and the tests
  that run it, when and by whom it was last saved, when and by whom it was activated, and a hash of its content. Active
  screen Flows are recorded too, without coverage, since Apex tests can't run them. Each snapshot also records the
  org-wide coverage, what started it (--trigger), and the commit checked out in --project-dir.

  Snapshots are never overwritten. Commit the ledger folder to git, for example from a CI job after each deploy and on a
  nightly schedule, and the history shows what Salesforce doesn't keep: coverage over time, coverage lost when a Flow is
  saved as a new version (Salesforce deletes a version's FlowTestCoverage when it changes), when the active version of a
  Flow changed, and whether the org runs the same content as source. The content hash is computed the same way from a
  source `.flow-meta.xml` file, so equal hashes mean the org runs what's in source.

  FlowTestCoverage is filled in when Apex tests run in the org with code coverage on (for example, `sf apex run test
  --test-level RunLocalTests --code-coverage --wait 60`). Plain `sf apex run test` and deployments record none, even
  deployments that run Apex tests. Reading each Flow's content for its hash takes one Tooling API query per Flow; pass
  --no-fingerprints to skip it.

  Who activated each version, and when, comes from the org's Setup Audit Trail, which shows a change made by hand in
  Setup as well as one made by a deployment. Salesforce keeps 180 days of it, so a version activated earlier has none,
  and reading it needs the View Setup and Configuration permission. Without that permission, the snapshot is saved
  without activations and a warning says why. The name recorded is the user's name when the snapshot was taken. When an
  admin was logged in as another user, the admin's username is recorded too. Pass --no-activations to skip reading it.

EXAMPLES
  Save a snapshot of the default org to ./flow-ledger:

    $ sf flowcov snapshot

  Save a snapshot of production from a CI job after a deploy:

    $ sf flowcov snapshot --target-org prod --trigger ci

  Save to another folder without reading Flow content:

    $ sf flowcov snapshot --ledger-dir ledger --no-fingerprints
```

_See code: [src/commands/flowcov/snapshot.ts](https://github.com/mcarvin8/sf-flow-coverage/blob/main/src/commands/flowcov/snapshot.ts)_

## `sf flowcov transform`

Write Flow element coverage as SonarQube, Cobertura, or lcov coverage reports.

```
USAGE
  $ sf flowcov transform --format sonar|cobertura|lcov... [--json] [--flags-dir <value>] [-o <value>] [--api-version
    <value>] [--deploy-result <value>] [--output-dir <value>] [-d <value>]

FLAGS
  -d, --project-dir=<value>    [default: .] Project root with the Flow metadata files. Report paths are relative to it.
  -o, --target-org=<value>     Username or alias of the target org.
      --api-version=<value>    Override the api version used for api requests made by this command
      --deploy-result=<value>  Deployment result to read Flow coverage from instead of the org: the --json output of `sf
                               project deploy start`.
      --format=<option>...     (required) Coverage format to write: sonar (SonarQube generic coverage), cobertura, or
                               lcov.
                               <options: sonar|cobertura|lcov>
      --output-dir=<value>     [default: coverage] Folder to write the coverage reports to.

GLOBAL FLAGS
  --flags-dir=<value>  Import flag values from a directory.
  --json               Format output as json.

DESCRIPTION
  Write Flow element coverage as SonarQube, Cobertura, or lcov coverage reports.

  Reads Flow coverage from the target org and maps it onto the project's Flow metadata files, so Flow coverage shows up
  next to Apex coverage in tools such as SonarQube, GitLab, Azure DevOps, or Codecov. Each executable element of a Flow
  (every element except the start element and resources such as variables and formulas) becomes one line: the line of
  its `<name>` in the `.flow-meta.xml` file, covered when any Apex test ran the element. A Flow's line coverage
  therefore equals its element coverage.

  Covers every active Flow and process that counts toward "Deploy processes and flows as active" and has a source file
  in the project. Paths in the reports are relative to --project-dir; run the command from the root your coverage tool
  expects. For SonarQube, the Flow files must be indexed (for example, include `**/*.flow-meta.xml` in
  `sonar.inclusions`) for their coverage to be imported.

  Coverage is read from FlowTestCoverage, which Salesforce fills in when Apex tests run in the org with coverage on (`sf
  apex run test --code-coverage`). Without `--code-coverage`, and in deployments, even ones that run Apex tests,
  Salesforce records no Flow coverage. When no Flow in the org has any coverage recorded, the command warns that the
  tests most likely ran without `--code-coverage`. When a Flow file's elements don't match the version the org covered,
  the command warns that its line coverage may be off.

  With --deploy-result, coverage comes from a deployment instead: pass the file saved from `sf project deploy start
  --json` (or `validate`, `report`, `resume`, or `quick`) for a deployment that ran Apex tests. Salesforce measures
  every active Flow's coverage from the tests a deployment runs and returns it in the result, but doesn't save it to
  FlowTestCoverage, so this is the only way to report it without running the tests again. It needs no org login. The
  result doesn't say which tests ran each Flow or each Flow's version number, and it only counts the tests that
  deployment ran. Salesforce's own Flow coverage warnings from the result are shown as warnings.

EXAMPLES
  Write a SonarQube generic coverage report to the coverage folder:

    $ sf flowcov transform --target-org ci-sandbox --format sonar

  Write Cobertura and lcov reports to a folder of your choice:

    $ sf flowcov transform --target-org ci-sandbox --format cobertura --format lcov --output-dir reports

  Write an lcov report from the tests a deployment ran, saved with `sf project deploy start --json > deploy.json`:

    $ sf flowcov transform --deploy-result deploy.json --format lcov
```

_See code: [src/commands/flowcov/transform.ts](https://github.com/mcarvin8/sf-flow-coverage/blob/main/src/commands/flowcov/transform.ts)_
<!-- commandsstop -->

## AI coding agent skill

Generated tests leave TODOs for what the command can't work out on its own. The `flowcov-fix-tests` [Agent Skill](https://agentskills.io) lets a coding agent work through them, in Claude Code, GitHub Copilot, or another agent that supports skills:

1. Run `sf flowcov scaffold --json` and read each class's TODOs.
2. Fill them in from the Flow's metadata, the validation rules, and the lookup filters.
3. Deploy the tests to a sandbox or scratch org and run them.
4. Fix failures caused by the test's data.
5. Report what needs a change in the org instead, such as field access or a record type assignment.

It works only in sandboxes and scratch orgs, and changes only the generated test classes.

```sh
# Claude Code (type these inside a Claude Code session)
/plugin marketplace add mcarvin8/sf-flow-coverage
/plugin install sf-flow-coverage@sf-flow-coverage

# GitHub Copilot CLI
copilot plugin marketplace add mcarvin8/sf-flow-coverage
copilot plugin install sf-flow-coverage@sf-flow-coverage

# Any agent, with the skills CLI
npx skills add mcarvin8/sf-flow-coverage
```

### Using the skill

You need the `sf-flow-coverage` CLI plugin (`sf plugins install sf-flow-coverage`) and an authenticated sandbox or scratch org.

In Claude Code, start the skill by name, with the Flow and the org:

```text
/flowcov-fix-tests Fix the generated Flow test for Account_After_Save against my-sandbox
```

Installed as a Claude Code plugin, the command is `/sf-flow-coverage:flowcov-fix-tests`. Other agents pick the skill up from a request such as "fix the generated Flow tests against my-sandbox" or "work through the flowcov TODOs".

Start with one Flow, then ask for all uncovered Flows once that works. The agent ends with a table of each class's result and the org changes the remaining failures need, then runs `sf flowcov readiness`.

The agent reads your org's metadata and test results, so use an AI tool your organization allows for that org's data.

## Programmatic API

The core logic is exported for use in your own scripts:

```typescript
import { OrgCoverageSource, buildReadinessReport, toolingQuery } from 'sf-flow-coverage';
import { Org } from '@salesforce/core';

const org = await Org.create({ aliasOrUsername: 'prod' });
const source = new OrgCoverageSource(toolingQuery(org.getConnection()));
const report = await buildReadinessReport({ source });
console.log(`Flow coverage, as Salesforce calculates it: ${report.salesforceCoveragePercent}%`);
```

`getTestMethodCoverage` reads what each test method ran on its own, for tools that work beside the test being written. For each method of the named test classes, it lists the Flows it ran (each Flow's active version, or its latest when none is active) and the elements it reached:

```typescript
for (const method of await source.getTestMethodCoverage(['AccountFlowTest'])) {
  for (const flow of method.flows) {
    console.log(`${method.methodName} runs ${flow.flowName}: ${flow.elementsCovered} of ${flow.elementsTotal} elements`);
  }
}
```

`takeSnapshot` saves a ledger snapshot of the org, as `sf flowcov snapshot` does, and returns it with the file's path:

```typescript
import { takeSnapshot } from 'sf-flow-coverage';

const { file } = await takeSnapshot({
  connection: org.getConnection(),
  org: { orgId: org.getOrgId(), username: org.getUsername() },
  ledgerDir: 'flow-ledger',
  projectDir: '.',
});
```

`scaffoldTests` generates the Apex tests `sf flowcov scaffold` does. Pass `orgScaffoldReaders` to read from the org what the command reads with `--target-org`: required fields, validation rules, lookup filters, email alert recipients, and the picklist values each record type allows:

```typescript
import { orgScaffoldReaders, scaffoldTests } from 'sf-flow-coverage';

const { created, skipped } = await scaffoldTests({
  flowNames: ['Account_After_Save'],
  projectDir: '.',
  ...orgScaffoldReaders(org.getConnection()),
});
```

`testCoverageDiagram` draws a Flow as one test sees it: a Mermaid flowchart with each element marked ✅ when this test runs it, 🔷 when only other tests do, and ❌ when no test does. Pass the elements the test ran and the elements any test ran:

```typescript
import { testCoverageDiagram } from 'sf-flow-coverage';

const [method] = await source.getTestMethodCoverage(['AccountFlowTest']);
const flow = method.flows[0];
const [allTests] = await source.getFlowCoverage([flow.flowName]);
const graph = await source.getFlowDiagramGraph(flow.flowVersionId);
if (graph) {
  console.log(testCoverageDiagram(graph, flow.coveredElementNames ?? [], allTests?.coveredElementNames ?? []));
}
```

## Issues

Bugs or feature requests? Submit an [issue](https://github.com/mcarvin8/sf-flow-coverage/issues). To contribute, or to try a pull request before it's released, see [CONTRIBUTING.md](CONTRIBUTING.md).

---

## License

[MIT](LICENSE.md)
