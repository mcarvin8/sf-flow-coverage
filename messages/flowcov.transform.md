# summary

Write Flow element coverage as SonarQube, Cobertura, or lcov coverage reports.

# description

Reads Flow coverage from the target org and maps it onto the project's Flow metadata files, so Flow coverage shows up next to Apex coverage in tools such as SonarQube, GitLab, Azure DevOps, or Codecov. Each executable element of a Flow (every element except the start element and resources such as variables and formulas) becomes one line: the line of its `<name>` in the `.flow-meta.xml` file, covered when any Apex test ran the element. A Flow's line coverage therefore equals its element coverage.

Covers every active Flow and process that counts toward "Deploy processes and flows as active" and has a source file in the project. Paths in the reports are relative to --project-dir; run the command from the root your coverage tool expects. For SonarQube, the Flow files must be indexed (for example, include `**/*.flow-meta.xml` in `sonar.inclusions`) for their coverage to be imported.

Coverage is read from FlowTestCoverage, which Salesforce fills in when Apex tests run in the org with coverage on (`sf apex run test --code-coverage`). Without `--code-coverage`, and in deployments, even ones that run Apex tests, Salesforce records no Flow coverage. When no Flow in the org has any coverage recorded, the command warns that the tests most likely ran without `--code-coverage`. When a Flow file's elements don't match the version the org covered, the command warns that its line coverage may be off.

With --deploy-result, coverage comes from a deployment instead: pass the file saved from `sf project deploy start --json` (or `validate`, `report`, `resume`, or `quick`) for a deployment that ran Apex tests. Salesforce measures every active Flow's coverage from the tests a deployment runs and returns it in the result, but doesn't save it to FlowTestCoverage, so this is the only way to report it without running the tests again. It needs no org login. The result doesn't say which tests ran each Flow or each Flow's version number, and it only counts the tests that deployment ran. Salesforce's own Flow coverage warnings from the result are shown as warnings.

# examples

- Write a SonarQube generic coverage report to the coverage folder:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --format sonar

- Write Cobertura and lcov reports to a folder of your choice:

  <%= config.bin %> <%= command.id %> --target-org ci-sandbox --format cobertura --format lcov --output-dir reports

- Write an lcov report from the tests a deployment ran, saved with `sf project deploy start --json > deploy.json`:

  <%= config.bin %> <%= command.id %> --deploy-result deploy.json --format lcov

# flags.format.summary

Coverage format to write: sonar (SonarQube generic coverage), cobertura, or lcov.

# flags.output-dir.summary

Folder to write the coverage reports to.

# flags.project-dir.summary

Project root with the Flow metadata files. Report paths are relative to it.

# flags.deploy-result.summary

Deployment result to read Flow coverage from instead of the org: the --json output of `sf project deploy start`.

# error.noOrg

Pass --target-org, or --deploy-result with a deployment's --json output.
