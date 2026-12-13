# The Flow coverage ledger

Salesforce keeps no history of Flow test coverage: it deletes a Flow version's `FlowTestCoverage` as soon as someone saves a change to the Flow. The ledger keeps that history in your own repository, as plain JSON files that git versions, so it needs no server and works in any org, including regulated ones.

`sf flowcov snapshot` writes the files, and `sf flowcov history` reads them. Other tools can read and write them too: this page and [the JSON Schema](../schemas/flow-ledger-snapshot.v1.json) are the contract.

## Layout

```text
flow-ledger/
  00D5g000000AbCdEAK/            one folder per org, named for its 18-character org ID
    2026-12-13T01-03-12Z.json    one file per snapshot, named for when it was taken (UTC)
    2026-12-14T05-00-07Z.json
  00D7x000000XyZwEAA/
    ...
```

- Files are never overwritten. A snapshot is a record of what an org ran at one moment; to correct history, add a snapshot.
- File names sort in time order. Colons in the time are written as `-`, so the names work on Windows.
- Within a file, Flows are sorted by name, so successive snapshots of an org diff cleanly in git.

## What a snapshot records

| Field | Meaning |
| --- | --- |
| `schemaVersion` | The file format's version: `1`. |
| `takenAt` | When the snapshot was taken, ISO 8601 in UTC. |
| `trigger` | What started it: `manual`, `ci` (a deploy pipeline), or `scheduled`. |
| `tool` | What wrote it, such as `sf-flow-coverage@0.15.0`. |
| `org` | `orgId`, and when known `username`, `instanceUrl`, and `isSandbox` (true for sandboxes and scratch orgs). |
| `git.commit` | The commit checked out where the snapshot ran, such as the commit a deploy job just deployed. Absent outside a git repository. |
| `summary` | `countedFlows` (active Flows that count toward deploy-as-active), `coveredFlows`, `coveragePercent` (one decimal place), `screenFlows`, and `coveredInactiveVersions` (latest inactive versions with a test, which Salesforce also counts). |
| `flows[]` | One entry per active Flow version, below. |

Each Flow:

| Field | Meaning |
| --- | --- |
| `flowName` | API name, with `namespace__` for managed Flows. |
| `flowVersionId`, `versionNumber` | The active version. |
| `processType`, `counted` | Its process type, and whether it counts toward the deploy-as-active requirement. Screen Flows (`Flow`) don't. |
| `covered` | Whether an Apex test ran this version. Absent for screen Flows, which no Apex test can run. |
| `elementsCovered`, `elementsTotal`, `elementCoveragePercent`, `coveredElementNames` | Present only for covered versions: Salesforce counts a version's elements only once a test runs it. |
| `tests[]` | The Apex test methods that ran it (`className`, `methodName`), sorted. |
| `lastModifiedDate`, `lastModifiedBy` | When and by whom the version was last saved: a user name, or a user ID when the name can't be read. |
| `activatedAt`, `activatedBy`, `activatedByDelegate` | When and by whom the version was last activated, from the Setup Audit Trail: the user's name when the snapshot was taken, and the username of anyone logged in as them. Absent when the audit trail wasn't read, or no longer has the activation (Salesforce keeps 180 days). |
| `fingerprintHash` | SHA-256 of the version's content fingerprint. Absent when the snapshot was taken with `--no-fingerprints`. |

### The content hash

The fingerprint is built the same way from a source `.flow-meta.xml` file and from the org's `Flow.Metadata`: elements and properties in a canonical form, with canvas positions, defaults, and other differences between the two formats left out. So an org's `fingerprintHash` equals the hash of the source file it was deployed from. A Flow whose hash doesn't match the file in git is running something else, such as a change made in the org or a hotfix that was never committed.

`sf flowcov drift` uses this to compare an org with the project's Flow files, or two orgs with each other. To compute it for a source file yourself, use the package's API:

```ts
import { readFile } from 'node:fs/promises';
import { fingerprintHashFromXml } from 'sf-flow-coverage';

const hash = fingerprintHashFromXml(await readFile('force-app/main/default/flows/My_Flow.flow-meta.xml', 'utf8'));
```

## Compatibility

- **Readers must ignore properties they don't know.** New optional properties can appear in any release without a new schema version.
- **A breaking change gets a new version.** Renaming or removing a property, or changing what one means, sets `schemaVersion` to 2 and adds `schemas/flow-ledger-snapshot.v2.json`. sf-flow-coverage refuses to read a file with a newer version than it knows, rather than misread it.
- The schema is published in the npm package (`sf-flow-coverage/schemas/flow-ledger-snapshot.v1.json`) and at its `$id` URL on GitHub, for editors and validators.

## Collecting history

A ledger is only as useful as its history. Take snapshots on a schedule and after each deploy, and commit them: [docs/ci/github-actions-snapshot.yml](ci/github-actions-snapshot.yml) is a GitHub Actions workflow to copy that does both for each org. Deploys don't record Flow coverage, even ones that run Apex tests, so after a deploy it runs the org's local tests with `--code-coverage` before the snapshot; otherwise every Flow the deploy changed would show as having lost coverage. It adds the org's history to the job summary, and, after committing, alerts on lost coverage, untested activations, and drift (`history --fail-on`, `drift --fail-on-drift`), optionally posting to Slack. A last job builds `sf flowcov dashboard` from the ledger and keeps it as a build artifact. Publishing it with GitHub Pages is opt-in (the repository variable `FLOWCOV_PUBLISH_DASHBOARD`), because Pages sites are public even from a private repository unless your GitHub plan offers private Pages.
