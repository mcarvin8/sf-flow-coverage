# summary

Build an HTML dashboard of Flow coverage from the ledger.

# description

Writes a single self-contained page, `index.html` in --output-dir, from every org in the ledger: each org's current coverage against the deploy-as-active threshold and its change since the previous snapshot, a chart of coverage over time (with its data as a table), recent changes from the history, and every active Flow with its coverage, version, and who last saved it. Uncovered Flows are listed first.

When --project-dir has Flow files, each org's latest snapshot is also compared with them, as `sf flowcov drift` does, and the page shows which Flows differ from source. Pass --no-drift to leave that out, for example when the ledger holds orgs that aren't deployed from this project.

The page loads nothing from elsewhere, so it can be opened from disk or kept as a CI build artifact. GitHub Pages sites are public, even from a private repository, unless your GitHub plan offers private Pages: the dashboard names every Flow and who last saved it. Coverage is the percentage Salesforce checks for deploy-as-active, which counts the latest inactive versions that have a test. It reads only the ledger and the project's files, so it needs no org login.

# examples

- Build the dashboard from ./flow-ledger into ./flow-dashboard:

  <%= config.bin %> <%= command.id %>

- Build it into ./site, without comparing with source:

  <%= config.bin %> <%= command.id %> --output-dir site --no-drift

# flags.ledger-dir.summary

Ledger folder that `sf flowcov snapshot` writes to.

# flags.output-dir.summary

Folder the dashboard's index.html is written to.

# flags.project-dir.summary

Salesforce DX project whose Flow files each org is compared with.

# flags.drift.summary

Compare each org's latest snapshot with the project's Flow files. On by default when the project has Flow files.

# flags.threshold.summary

Coverage percentage the org needs to deploy Flows as active, shown as a line on each chart.

# info.written

Wrote a dashboard of %s org(s) to %s.

# error.emptyLedger

%s has no org folders. Take a snapshot with `sf flowcov snapshot` first.
