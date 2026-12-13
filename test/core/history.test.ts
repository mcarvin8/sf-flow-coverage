import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { matchAlerts } from '../../src/core/alerts.js';
import {
  describeAlert,
  describeLedgerEvent,
  formatSnapshotTime,
  historyLines,
  historyMarkdown,
} from '../../src/core/history.js';
import { readSnapshots } from '../../src/core/ledger.js';
import { diffLedger } from '../../src/core/ledgerDiff.js';

const LEDGER = resolve('test/fixtures/ledger');
const ORG = '00Dgw000004j566EAA';

describe('describeLedgerEvent', () => {
  it('words each kind of event, with what the snapshot recorded', () => {
    const saved = { lastModifiedBy: 'Ada', lastModifiedDate: '2026-12-13T09:00:00.000+0000' };
    expect(describeLedgerEvent({ kind: 'coverage-percent-changed', from: 50, to: 75 })).toBe(
      'Org-wide Flow coverage went from 50% to 75%.',
    );
    expect(describeLedgerEvent({ kind: 'flow-activated', flowName: 'New', versionNumber: 1, ...saved })).toBe(
      'New was activated as version 1 (saved by Ada on 2026-12-13).',
    );
    expect(describeLedgerEvent({ kind: 'flow-activated', flowName: 'New' })).toBe('New was activated as version ?.');
    // With the audit trail: who activated it and when; who saved it only when that's someone else.
    const activated = { activatedBy: 'Bo', activatedAt: '2026-12-13T10:00:05.000Z' };
    expect(
      describeLedgerEvent({
        kind: 'flow-activated',
        flowName: 'New',
        versionNumber: 1,
        untested: true,
        ...saved,
        ...activated,
      }),
    ).toBe(
      'New was activated as version 1 by Bo at 2026-12-13 10:00:05 UTC, with no Apex test running it (saved by Ada on 2026-12-13).',
    );
    expect(
      describeLedgerEvent({
        kind: 'flow-activated',
        flowName: 'New',
        versionNumber: 1,
        ...saved,
        ...activated,
        activatedBy: 'Ada',
      }),
    ).toBe('New was activated as version 1 by Ada at 2026-12-13 10:00:05 UTC.');
    expect(
      describeLedgerEvent({
        kind: 'version-changed',
        flowName: 'Alpha',
        fromVersion: 4,
        toVersion: 5,
        ...activated,
        activatedByDelegate: 'ops@example.com',
      }),
    ).toBe(
      'Alpha changed from version 4 to version 5, activated by Bo (ops@example.com logged in as them) at 2026-12-13 10:00:05 UTC.',
    );
    expect(
      describeLedgerEvent({
        kind: 'flow-activated',
        flowName: 'New',
        versionNumber: 1,
        activatedAt: activated.activatedAt,
      }),
    ).toBe('New was activated as version 1 at 2026-12-13 10:00:05 UTC.');
    expect(
      describeLedgerEvent({ kind: 'version-changed', flowName: 'Alpha', fromVersion: 4, toVersion: 5, untested: true }),
    ).toBe('Alpha changed from version 4 to version 5, with no Apex test running it.');
    expect(describeLedgerEvent({ kind: 'flow-activated', flowName: 'New', versionNumber: 1, untested: true })).toBe(
      'New was activated as version 1, with no Apex test running it.',
    );
    expect(describeLedgerEvent({ kind: 'flow-deactivated', flowName: 'Gone', versionNumber: 4 })).toBe(
      'Gone is no longer active (it was version 4).',
    );
    expect(
      describeLedgerEvent({
        kind: 'version-changed',
        flowName: 'Alpha',
        fromVersion: 1,
        toVersion: 2,
        contentChanged: false,
        lastModifiedBy: 'Ada',
      }),
    ).toBe('Alpha changed from version 1 to version 2, with the same content (saved by Ada).');
    expect(
      describeLedgerEvent({
        kind: 'version-changed',
        flowName: 'Alpha',
        toVersion: 2,
        lastModifiedDate: '2026-12-13T09:00:00Z',
      }),
    ).toBe('Alpha changed from version ? to version 2 (saved on 2026-12-13).');
    expect(describeLedgerEvent({ kind: 'coverage-lost', flowName: 'Alpha', versionChanged: true })).toContain(
      'Salesforce deletes coverage when a Flow is saved',
    );
    expect(describeLedgerEvent({ kind: 'coverage-lost', flowName: 'Alpha', versionChanged: false })).toBe(
      'Alpha lost its coverage: no Apex test runs it any more.',
    );
    expect(describeLedgerEvent({ kind: 'coverage-gained', flowName: 'Alpha' }, (n) => `\`${n}\``)).toBe(
      '`Alpha` is now run by an Apex test.',
    );
    expect(
      describeLedgerEvent({
        kind: 'element-coverage-changed',
        flowName: 'Alpha',
        from: { covered: 2, total: 3 },
        to: { covered: 3, total: 3 },
      }),
    ).toBe('Alpha: tests now run 3 of 3 elements (was 2 of 3).');
  });

  it('formats snapshot times to the second, in UTC', () => {
    expect(formatSnapshotTime('2026-12-13T01:03:33.123Z')).toBe('2026-12-13 01:03:33 UTC');
  });
});

describe('history output on a real ledger', () => {
  it('lists the changes newest first, in the terminal and as Markdown', async () => {
    const snapshots = await readSnapshots(LEDGER, ORG);
    const diffs = diffLedger(snapshots);

    const lines = historyLines(snapshots, diffs);
    expect(lines[0]).toBe(
      '6 snapshots from 2026-12-13 01:03:12 UTC to 2026-12-13 01:05:00 UTC. Org-wide Flow coverage stayed at 66.7%.',
    );
    expect(lines[2]).toBe('2026-12-13 01:05:00 UTC (manual, commit 7c0ad78)');
    expect(lines).toContain('  - Flowcov_Account_Partial: tests now run 3 of 3 elements (was 2 of 3).');

    const markdown = historyMarkdown(snapshots, diffs);
    expect(markdown).toContain('## Flow coverage history\n\nOrg `00Dgw000004j566EAA`. 6 snapshots');
    expect(markdown).toContain('### 2026-12-13 01:05:00 UTC (manual, commit `7c0ad78`)\n\n- Org-wide');
    expect(markdown).toContain('- `Flowcov_Case_Untested` is now run by an Apex test.');
    expect(markdown.indexOf('01:05:00')).toBeLessThan(markdown.indexOf('01:03:33'));
    expect(markdown.endsWith('\n')).toBe(true);
  });

  it('says so when nothing changed, and leaves out the commit when none was recorded', async () => {
    const [first] = await readSnapshots(LEDGER, ORG);
    const { git: _, ...noGit } = first;
    const again = { ...noGit, takenAt: '2026-12-14T00:00:00.000Z' };
    const diffs = diffLedger([first, again]);
    expect(historyLines([first, again], diffs)).toEqual([
      '2 snapshots from 2026-12-13 01:03:12 UTC to 2026-12-14 00:00:00 UTC. Org-wide Flow coverage stayed at 66.7%.',
      '',
      'No changes between snapshots.',
    ]);
    expect(historyMarkdown([first, again], diffs)).toContain('No changes between snapshots.\n');

    const changed = diffLedger([first, { ...again, summary: { ...first.summary, coveredFlows: 3 } }]);
    expect(historyLines([first, again], changed)[2]).toBe('2026-12-14 00:00:00 UTC (scheduled)');
  });
});

describe('alerts in the history', () => {
  it("lists the latest change's alerts first in the Markdown, and words each one", async () => {
    const snapshots = await readSnapshots(LEDGER, ORG);
    const diffs = diffLedger(snapshots);
    const alerts = matchAlerts(diffs[diffs.length - 1], ['coverage-lost']);
    expect(describeAlert(alerts[0])).toBe(
      'coverage-lost: Flowcov_Contact_Full lost its coverage: no Apex test has run the new version yet, since Salesforce deletes coverage when a Flow is saved.',
    );
    const markdown = historyMarkdown(snapshots, diffs, alerts);
    expect(markdown).toContain(
      '> [!CAUTION]\n> 1 alert(s) in the latest change:\n> - coverage-lost: `Flowcov_Contact_Full` lost',
    );
    expect(markdown.indexOf('[!CAUTION]')).toBeLessThan(markdown.indexOf('### '));
    expect(historyMarkdown(snapshots, diffs)).not.toContain('CAUTION');
  });
});
