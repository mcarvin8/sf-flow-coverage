# Contributing to sf-flow-coverage

Thanks for helping. Bug reports, Flows the plugin gets wrong, and pull requests are all welcome. For anything large, open an [issue](https://github.com/mcarvin8/sf-flow-coverage/issues) first so we can agree on the approach. Ideas already under consideration are in the [backlog](docs/BACKLOG.md).

## Trying a pull request

To try a change before it's released, install the preview build of its pull request. Each pull request has a comment with the command, which installs from [pkg.pr.new](https://pkg.pr.new) instead of npm:

```bash
sf plugins install https://pkg.pr.new/sf-flow-coverage@<commit>
```

The plugin isn't signed, so `sf plugins install` asks for confirmation; in CI, pipe `echo y |` into it. To go back to the released version, run `sf plugins install sf-flow-coverage@<version>`.

Pull requests from forks get a preview build too, but no comment, since their workflow token can't write to the pull request. The install command is in the log of the **Preview build** check.

## Setup

You need Node.js 22.22 or later, the [Salesforce CLI](https://developer.salesforce.com/tools/salesforcecli), and npm (not yarn).

```bash
git clone https://github.com/mcarvin8/sf-flow-coverage.git
cd sf-flow-coverage
npm ci
npm run build
```

`npm ci` also installs the git hooks (husky). To use your local build as `sf flowcov`, link it, and rebuild after each change:

```bash
sf plugins link .
sf plugins unlink sf-flow-coverage   # when you're done
```

## Code layout

- `src/core`: the logic, unit-tested without an org.
- `src/commands/flowcov`: thin oclif commands that read flags and call `src/core`.
- `messages/*.md`: each command's help text, flags, and examples.
- `test/core`, `test/commands`: unit and command tests. `test/fixtures/project` is a Salesforce DX project with one Flow per supported type.

## Building and testing

| Command | What it does |
| --- | --- |
| `npm run build` | Compiles TypeScript and runs Biome |
| `npm run test` | Type-checks the tests, runs Vitest with coverage, and lints |
| `npm run lint:dependencies` | knip: unused files, exports, and dependencies |
| `npm run format` | Formats `src` and `test` with Biome |
| `npm run test:nuts` | Runs the commands through the real CLI; no org needed |
| `npm run test:nuts:org` | Runs readiness, gate, and transform against a scratch org; needs a Dev Hub (see below) |
| `npm run test:mutation:incremental` | Mutation testing (Stryker) on the `src` files you changed |
| `npm run readme` | Regenerates the command reference in the README |

Coverage must stay at or above 95% for lines, statements, branches, and functions, or CI fails. Unit tests use the fake coverage source in `test/helpers.ts` instead of an org.

Scaffold's generated Apex is snapshot-tested. When you change a template on purpose, update the snapshot with `npx vitest run test/core/apexTemplate.test.ts -u` and read the diff: the generated Apex must still compile.

On Windows, run Vitest from a path with an upper-case drive letter (`C:\...`, not `c:\...`). With a lower-case one, every test file fails with `TypeError: Cannot read properties of undefined (reading 'config')`.

### Org NUTs

`test/org-nuts` creates a one-day scratch org, deploys `test/fixtures/org-project` (three Flows with known coverage and the Apex test that gives it to them), runs that test with `--code-coverage`, checks the results of `readiness`, `gate`, and `transform`, and deletes the scratch org. To run them locally, give testkit your Dev Hub's auth URL:

```bash
# bash; in PowerShell, $env:TESTKIT_AUTH_URL = (sf org auth show-sfdx-auth-url --target-org <dev hub> --json | ConvertFrom-Json).result.sfdxAuthUrl
export TESTKIT_AUTH_URL=$(sf org auth show-sfdx-auth-url --target-org <dev hub> --json | node -p "JSON.parse(require('fs').readFileSync(0)).result.sfdxAuthUrl")
npm run test:nuts:org
```

`sf org display --verbose` no longer shows the auth URL, so testkit's `TESTKIT_HUB_USERNAME` shortcut doesn't work. A Developer Edition Dev Hub allows only a few active scratch orgs, so free one if the run fails with `LIMIT_EXCEEDED`.

In CI, the **Org NUTs** workflow runs them weekly, by hand, and on pull requests labeled `org-nuts`. Add the label when a change touches how the commands read the org, such as the Tooling API queries or the coverage calculation, or how coverage diagrams are drawn: each run adds the gate's Markdown report for the fixture's three Flows, diagrams included, to its job summary, so you can check them as GitHub renders them.

## Changing a command

- Put the logic in `src/core` and keep the command thin.
- Put user-facing text in `messages/flowcov.<command>.md`. Keep each example short enough to fit on one line of the command reference (under 120 characters, including the README's `    $ ` prefix): `oclif readme` wraps longer ones differently on Linux and Windows. A test checks this.
- Run `npm run readme` and commit the regenerated `README.md`. The pre-push hook fails if you forget.
- Update the prose sections of the README by hand when behavior changes.

## Commits and pull requests

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/), and the commit hook (commitlint) rejects anything else:

```text
feat(gate): add --min-element-coverage flag
fix(scaffold): avoid Apex reserved words in generated variable names
docs: explain the coverage threshold
```

Releases are automated with release-please, which picks the next version from these messages: `feat` is a minor release, `fix` a patch, and `feat!`/`fix!` (or a `BREAKING CHANGE:` footer) a major one. `docs`, `test`, `refactor`, `build`, `ci`, and `chore` don't release on their own.

Before merging release-please's release pull request, add the `org-nuts` label to it and wait for the **Org NUTs** check to pass. release-please opens that pull request with the workflow token, which doesn't start other workflows, so the release pull request gets no checks of its own; adding the label yourself starts the org NUTs on exactly what's about to be published.

Pull requests are squash-merged, so the pull request title becomes the commit message and must follow the same format. In the description, say what changed, why (link the issue), and how you tested it, including anything you checked against a real org.

Before you push, run `npm run build` and `npm run test`. CI runs lint, knip, unit tests on Linux, Windows, and macOS with three Node.js versions, and the NUTs. It also publishes a preview build of the pull request and runs the smoke test on it: the same checks a release runs after publishing to npm, installing the package into the Salesforce CLI and running the NUTs through it.
