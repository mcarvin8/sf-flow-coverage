# summary

Require Apex test coverage for every Flow a pull request changes.

# description

Salesforce only checks that the org-wide total stays at or above 75%, so a single Flow with no tests can still be deployed as active. This gate checks each changed Flow on its own: every active autolaunched Flow or process changed between --from and --to must be run by at least one Apex test, and optionally reach a minimum element coverage.

Coverage is read from FlowTestCoverage in the target org. Deploy the branch to the target org and run Apex tests there with `sf apex run test --code-coverage` before running the gate. Without `--code-coverage`, Salesforce records no Flow coverage. When no Flow in the org has any coverage recorded, the command warns that the tests most likely ran without `--code-coverage`. Inactive Flows and other process types that don't count toward deploy-as-active are skipped. A changed active screen Flow gets the result REVIEW: screen Flows don't count, and Apex tests can't run a Flow with screens, so it needs testing by hand. REVIEW doesn't fail the gate. The gate does check the subflows a changed screen Flow calls, which Apex tests can run, and warns about any without a test (see --screen-flow-check).

The gate also fails a Flow when the org has no active version of it, or when its active version is older than its latest version. Both usually mean the branch was deployed inactive, so the org's coverage doesn't belong to the version in the pull request.

With --from, the gate also compares each changed Flow at --to with the org's version: its process type, start element and entry criteria, Flow properties such as the API version and label, and each element and resource: which ones exist and what each one contains, such as a decision's conditions or an assignment's values. Canvas positions and Flow Builder's own settings are ignored. A difference usually means the branch wasn't deployed to the org. By default this is a warning; use --content-check to fail instead, or to skip the comparison.

To leave out Flows a team has chosen not to test yet, such as legacy Flows, list them in a `.flowcovignore` file in --project-dir or pass --exclude. Excluded Flows are skipped, with the pattern that matched them as the reason. Exclusions only affect the gate: Salesforce still counts every active Flow toward the org-wide total that `sf flowcov readiness` reports.

For a Flow that tests run only in part, the --json output lists the elements no test runs, and a Flow that fails --min-element-coverage names them in its reason. With --output-format markdown, the report also draws each such Flow as a Mermaid diagram with every element marked as run by a test or not, which GitHub renders in pull request comments and job summaries (see --diagram).

With --deploy-result, coverage comes from a deployment instead: pass the file saved from `sf project deploy start --json` (or `validate`, `report`, `resume`, or `quick`) for a deployment that ran Apex tests. Salesforce measures every active Flow's coverage from the tests a deployment runs and returns it in the result, but doesn't save it to FlowTestCoverage, so this is the only way to report it without running the tests again. It needs no org login. The result doesn't say which tests ran each Flow or each Flow's version number, and it only counts the tests that deployment ran. Salesforce's own Flow coverage warnings from the result are shown as warnings. Add --target-org as well to compare content (--content-check) and draw diagrams, which need the Flow's content from the org; without it, they're skipped.

Exits with code 1 when any Flow fails.

# examples

- Check the Flows changed in a pull request:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --from origin/main --to HEAD

- Also require 60% element coverage per Flow:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --from origin/main --min-element-coverage 60

- Check them against the tests a deployment ran, saved with `sf project deploy start --json > deploy.json`:

  <%= config.bin %> <%= command.id %> --deploy-result deploy.json --from origin/main

- Fail when the org runs a different version of a changed Flow than the branch:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --from origin/main --content-check fail

- Skip legacy Flows, and print the results as Markdown for a pull request comment or job summary:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --from origin/main --exclude "Legacy_*" --output-format markdown

- Draw a coverage diagram for every checked Flow in the Markdown report:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --from origin/main --output-format markdown --diagram all

- Write each coverage diagram to its own file instead of the Markdown report:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --from origin/main --diagram-dir coverage/diagrams

- Check named Flows without git:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --flow Account_After_Save --flow Close_Cases

# flags.from.summary

Git ref the pull request merges into (the gate compares from the merge base of this ref).

# flags.to.summary

Git ref with the changes.

# flags.flow.summary

Flow API name to check. Use instead of --from to skip git.

# flags.project-dir.summary

Git repository to read changed Flows from.

# flags.min-element-coverage.summary

Minimum percentage of each Flow's elements that tests must run.

# flags.content-check.summary

What to do when a changed Flow's content differs from the org's version.

# flags.content-check.description

"warn" prints a warning, "fail" fails a Flow that would otherwise pass, and "off" skips the comparison (and its one Tooling API query per Flow). Only applies with --from.

# flags.screen-flow-check.summary

What to do when a changed screen Flow calls a subflow no Apex test runs.

# flags.screen-flow-check.description

Apex tests can't run a screen Flow, but they can run the autolaunched subflows it calls. The gate reads each changed screen Flow's active version in the org (one Tooling API query per Flow) and checks those subflows. "warn" adds a warning to the screen Flow's REVIEW result, "fail" fails the screen Flow instead, and "off" skips the check and its queries. The --json output also lists the invocable Apex classes each screen Flow calls, with their line coverage.

# flags.exclude.summary

Flow API name or file path pattern for a Flow the gate skips.

# flags.exclude.description

A pattern without "/" matches Flow API names, ignoring case; a pattern with "/" matches file paths from the repository root. "*" matches any characters except "/", "**" matches any characters, and "?" matches one character. A path ending in "/" matches everything under it. Patterns add to those in .flowcovignore, which lists one pattern per line with an optional "# reason" after it:

  # Deferred until the Q3 rewrite
  Legacy_*
  Close_Old_Cases  # replaced by Case_Closure next release
  force-app/main/legacy/

# flags.diagram.summary

Which checked Flows to draw as coverage diagrams in the Markdown and JSON output.

# flags.diagram.description

"uncovered" draws the Flows some Apex test runs but not every element of, "all" draws every Flow the gate checks against the org's coverage, and "off" draws none. Each diagram is a Mermaid flowchart of the org's version of the Flow, with each element marked ✅ (run by a test) or ❌ (not run by any test), in a collapsed section of the Markdown report and in the `diagram` field of the --json output. Flows with more than 60 elements aren't drawn; the report lists their uncovered elements instead. The human output doesn't show diagrams. Drawing reuses the Flow content the gate already reads, so it adds no Tooling API queries for Flows tests run only in part.

# flags.diagram-dir.summary

Directory to write each coverage diagram to, one Markdown file per Flow.

# flags.diagram-dir.description

Writes each diagram --diagram draws to `<Flow>.md` in this directory, with the Flow's element coverage, and adds its path to the `diagramPath` field of the --json output. The Markdown report then says where the diagrams are instead of drawing them, which keeps it short enough for a pull request comment. Upload the directory as a CI artifact, or post each file as a comment of its own. Works with every --output-format. Files are overwritten; other files in the directory are left alone.

# warning.diagramDirWithDiagramOff

--diagram-dir has no effect with --diagram off, so no diagram files are written.

# error.noInput

Provide --from to check changed Flows, or --flow to check named Flows.

# flags.output-format.summary

Format of the report printed to standard output.

# flags.output-format.description

"human" prints tables and warnings to the terminal. "markdown" prints the results as one Markdown document, warnings included, for a pull request comment or a GitHub Actions job summary. Redirect it to a file, for example `>> "$GITHUB_STEP_SUMMARY"`. --json takes precedence over both.

# flags.deploy-result.summary

Deployment result to read Flow coverage from instead of the org: the --json output of `sf project deploy start`.

# error.noOrg

Pass --target-org, or --deploy-result with a deployment's --json output.
