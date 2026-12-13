# summary

Show what changed in an org's Flows and their coverage, from the snapshots in a ledger.

# description

Reads the snapshots `sf flowcov snapshot` saved for one org and compares each one with the one before it, newest change first: org-wide coverage going up or down, Flows activated or no longer active, a Flow's active version changing (who saved it, and whether its content changed), coverage lost (including coverage Salesforce deleted because a Flow was saved as a new version), coverage gained, and tests running more or fewer of a Flow's elements.

It reads only the ledger, so it needs no org login, and works on a ledger committed to git in CI. It shows the ledger's only org, or the one named with --org-id when the ledger holds several. --output-format markdown prints the history as Markdown for a pull request comment or a GitHub Actions job summary.

# examples

- Show the history of the only org in ./flow-ledger:

  <%= config.bin %> <%= command.id %>

- Show one org's history from another ledger folder:

  <%= config.bin %> <%= command.id %> --ledger-dir ledger --org-id 00D5g000000AbCdEAK

- Fail a CI job when the latest snapshot lost coverage or activated an untested Flow:

  <%= config.bin %> <%= command.id %> --fail-on coverage-lost --fail-on untested-activation

- Add the history to a GitHub Actions job summary:

  <%= config.bin %> <%= command.id %> --output-format markdown >> "$GITHUB_STEP_SUMMARY"

# flags.ledger-dir.summary

Ledger folder that `sf flowcov snapshot` writes to.

# flags.org-id.summary

ID of the org to show, the name of its folder in the ledger. Needed when the ledger holds more than one org.

# flags.fail-on.summary

Exit with code 1 when the latest change matches this alert.

# flags.fail-on.description

Checks only the latest change, between the two newest snapshots, so an old event doesn't fail every run after it: run it right after taking a snapshot. "coverage-lost" is a Flow no Apex test runs any more, including one saved as a new version, which Salesforce deletes coverage for. "coverage-dropped" is org-wide coverage going down. "untested-activation" is a Flow that counts toward deploy-as-active becoming active, or getting a new active version, with no Apex test running it. "version-changed", "flow-activated", and "flow-deactivated" match every change of that kind. Matching events are listed as warnings, at the top of the Markdown report, and in the "alerts" field of the --json output. With fewer than two snapshots, nothing can match.

# flags.output-format.summary

Format of the history printed to standard output.

# info.tooFewSnapshots

The ledger has %s snapshot(s) of org %s. History needs at least two: take another with `sf flowcov snapshot`.

# error.noSuchOrg

The ledger has no snapshots of org %s. Look in %s for the org IDs it has, or pass another --org-id.

# error.emptyLedger

%s has no org folders. Take a snapshot with `sf flowcov snapshot` first.

# error.chooseOrg

%s holds more than one org (%s). Choose one with --org-id.
