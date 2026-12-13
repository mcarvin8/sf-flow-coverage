# summary

Save a snapshot of the org's active Flows and their coverage to a ledger folder in your repository.

# description

Writes one JSON file per run to `<ledger-dir>/<org ID>/<time>.json`, recording what the org runs right now: every active Flow version, whether it counts toward the deploy-as-active requirement, its Apex test coverage and the tests that run it, when and by whom it was last saved, when and by whom it was activated, and a hash of its content. Active screen Flows are recorded too, without coverage, since Apex tests can't run them. Each snapshot also records the org-wide coverage, what started it (--trigger), and the commit checked out in --project-dir.

Snapshots are never overwritten. Commit the ledger folder to git, for example from a CI job after each deploy and on a nightly schedule, and the history shows what Salesforce doesn't keep: coverage over time, coverage lost when a Flow is saved as a new version (Salesforce deletes a version's FlowTestCoverage when it changes), when the active version of a Flow changed, and whether the org runs the same content as source. The content hash is computed the same way from a source `.flow-meta.xml` file, so equal hashes mean the org runs what's in source.

FlowTestCoverage is filled in when Apex tests run in the org with code coverage on (for example, `sf apex run test --test-level RunLocalTests --code-coverage --wait 60`). Plain `sf apex run test` and deployments record none, even deployments that run Apex tests. Reading each Flow's content for its hash takes one Tooling API query per Flow; pass --no-fingerprints to skip it.

Who activated each version, and when, comes from the org's Setup Audit Trail, which shows a change made by hand in Setup as well as one made by a deployment. Salesforce keeps 180 days of it, so a version activated earlier has none, and reading it needs the View Setup and Configuration permission. Without that permission, the snapshot is saved without activations and a warning says why. The name recorded is the user's name when the snapshot was taken. When an admin was logged in as another user, the admin's username is recorded too. Pass --no-activations to skip reading it.

# examples

- Save a snapshot of the default org to ./flow-ledger:

  <%= config.bin %> <%= command.id %>

- Save a snapshot of production from a CI job after a deploy:

  <%= config.bin %> <%= command.id %> --target-org prod --trigger ci

- Save to another folder without reading Flow content:

  <%= config.bin %> <%= command.id %> --ledger-dir ledger --no-fingerprints

# flags.ledger-dir.summary

Folder the snapshot is written to, under a subfolder named for the org ID.

# flags.project-dir.summary

Git repository whose checked-out commit is recorded in the snapshot.

# flags.trigger.summary

What started this snapshot: a person (manual), a deploy pipeline (ci), or a schedule (scheduled).

# flags.fingerprints.summary

Read each Flow's content to record its hash. Takes one Tooling API query per Flow.

# flags.activations.summary

Read who activated each Flow version, and when, from the Setup Audit Trail.

# warning.activations

Saved without activations: couldn't read the Setup Audit Trail, which needs the View Setup and Configuration permission (%s).
