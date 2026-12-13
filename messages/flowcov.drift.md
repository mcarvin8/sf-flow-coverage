# summary

Check whether an org runs the Flows in source, or the same Flows as another org, from the ledger.

# description

Compares an org's latest snapshot in the ledger with the Flow files in --project-dir: each Flow either matches, differs (the org runs content that isn't in source, such as a change made in the org or a hotfix that was never committed), is active in the org with no source file, or is Active in a source file but not active in the org. Draft and Obsolete source files aren't expected to be active, and managed package Flows are left out, since they have no source in the project.

With --compare-org-id, it compares the org's latest snapshot with another org's instead, such as UAT with production: Flows that differ, and Flows active in only one of them.

Content is compared by the hash `sf flowcov snapshot` records, which is the same for a source file and the org version deployed from it, so it ignores canvas positions and other differences that don't change what the Flow does. A snapshot taken with --no-fingerprints has no hashes to compare. It reads only the ledger and the project's files, so it needs no org login. Pass --fail-on-drift to exit with code 1 when anything drifted, for CI.

# examples

- Check whether the ledger's only org runs what's in this project:

  <%= config.bin %> <%= command.id %>

- Fail a CI job when production drifted from source:

  <%= config.bin %> <%= command.id %> --org-id 00D5g000000AbCdEAK --fail-on-drift

- Compare UAT with production, as Markdown for a job summary:

  <%= config.bin %> <%= command.id %> --org-id 00D5g000000AbCdEAK --compare-org-id 00D7x000000XyZwEAA --output-format markdown

# flags.ledger-dir.summary

Ledger folder that `sf flowcov snapshot` writes to.

# flags.org-id.summary

ID of the org to check, the name of its folder in the ledger. Needed when the ledger holds more than one org.

# flags.project-dir.summary

Salesforce DX project whose Flow files are compared with the org.

# flags.compare-org-id.summary

ID of another org in the ledger to compare with, instead of the project's Flow files.

# flags.fail-on-drift.summary

Exit with code 1 when a Flow differs or is active on only one side.

# flags.output-format.summary

Format of the report printed to standard output.

# error.noSuchOrg

The ledger has no snapshots of org %s. Look in %s for the org IDs it has.

# error.emptyLedger

%s has no org folders. Take a snapshot with `sf flowcov snapshot` first.

# error.chooseOrg

%s holds more than one org (%s). Choose one with --org-id.

# error.sameOrg

--compare-org-id is the same org as --org-id (%s). Name a different org to compare with.
