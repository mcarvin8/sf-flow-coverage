import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { type LedgerFlow, type LedgerSnapshot, readSnapshots } from '../../src/core/ledger.js';
import { diffLedger, diffSnapshots } from '../../src/core/ledgerDiff.js';

/**
 * Six snapshots of one scratch org, written by sf-flow-coverage 0.14.0 while: a Flow was saved as a
 * new version (coverage lost), tests were rerun (coverage back), a test was added for a missed
 * path, a test was added for an untested Flow (100%), and an uncommitted hotfix was deployed.
 */
const LEDGER = resolve('test/fixtures/ledger');
const ORG = '00Dgw000004j566EAA';

describe('diffLedger on a real ledger', () => {
  it('finds each change between consecutive snapshots', async () => {
    const diffs = diffLedger(await readSnapshots(LEDGER, ORG));
    expect(diffs.map((d) => [d.from, d.to])).toHaveLength(5);
    expect(diffs.every((d) => d.orgId === ORG)).toBe(true);
    expect(diffs.map((d) => [d.trigger, d.commit?.slice(0, 7)])).toEqual([
      ['ci', '77149ae'],
      ['ci', '77149ae'],
      ['ci', '3804653'],
      ['scheduled', '7c0ad78'],
      ['manual', '7c0ad78'],
    ]);

    // The Partial Flow is saved as version 2: its coverage is deleted.
    expect(diffs[0].events).toMatchObject([
      { kind: 'coverage-percent-changed', from: 66.7, to: 33.3 },
      {
        kind: 'version-changed',
        flowName: 'Flowcov_Account_Partial',
        fromVersion: 1,
        toVersion: 2,
        contentChanged: true,
        lastModifiedBy: 'User User',
      },
      { kind: 'coverage-lost', flowName: 'Flowcov_Account_Partial', versionChanged: true },
    ]);
    expect(diffs[0].events[1]).toHaveProperty('lastModifiedDate');

    // Tests rerun: version 2 is covered.
    expect(diffs[1].events).toEqual([
      { kind: 'coverage-percent-changed', from: 33.3, to: 66.7 },
      { kind: 'coverage-gained', flowName: 'Flowcov_Account_Partial' },
    ]);

    // A test for the Other path: every element of version 2 runs.
    expect(diffs[2].events).toEqual([
      {
        kind: 'element-coverage-changed',
        flowName: 'Flowcov_Account_Partial',
        from: { covered: 2, total: 3 },
        to: { covered: 3, total: 3 },
      },
    ]);

    // A test for the Case Flow: 100%.
    expect(diffs[3].events).toEqual([
      { kind: 'coverage-percent-changed', from: 66.7, to: 100 },
      { kind: 'coverage-gained', flowName: 'Flowcov_Case_Untested' },
    ]);

    // An uncommitted hotfix deployed as a new version of the Contact Flow.
    expect(diffs[4].events).toMatchObject([
      { kind: 'coverage-percent-changed', from: 100, to: 66.7 },
      {
        kind: 'version-changed',
        flowName: 'Flowcov_Contact_Full',
        fromVersion: 1,
        toVersion: 2,
        contentChanged: true,
      },
      { kind: 'coverage-lost', flowName: 'Flowcov_Contact_Full', versionChanged: true },
    ]);
  });
});

const flow = (flowName: string, overrides: Partial<LedgerFlow> = {}): LedgerFlow => ({
  flowName,
  flowVersionId: `301000000000${flowName.slice(0, 3)}AAA`,
  versionNumber: 1,
  processType: 'AutoLaunchedFlow',
  counted: true,
  covered: true,
  elementsCovered: 1,
  elementsTotal: 2,
  ...overrides,
});

const snapshot = (flows: LedgerFlow[], overrides: Partial<LedgerSnapshot> = {}): LedgerSnapshot => ({
  schemaVersion: 1,
  takenAt: '2026-12-13T00:00:00.000Z',
  trigger: 'manual',
  tool: 'sf-flow-coverage@0.14.0',
  org: { orgId: ORG },
  summary: { countedFlows: flows.length, coveredFlows: 0, coveragePercent: 50, screenFlows: 0 },
  flows,
  ...overrides,
});

describe('diffSnapshots', () => {
  it('finds nothing when nothing changed', () => {
    const same = snapshot([flow('Alpha'), flow('Screen', { processType: 'Flow', counted: false, covered: undefined })]);
    expect(diffSnapshots(same, { ...same, takenAt: '2026-12-14T00:00:00.000Z' })).toEqual({
      orgId: ORG,
      from: '2026-12-13T00:00:00.000Z',
      to: '2026-12-14T00:00:00.000Z',
      trigger: 'manual',
      events: [],
    });
  });

  it('reports Flows activated and deactivated, with who saved the new one', () => {
    const diff = diffSnapshots(
      snapshot([flow('Gone', { versionNumber: 4 })]),
      snapshot([flow('New', { versionNumber: 1, lastModifiedBy: 'Ada', lastModifiedDate: '2026-12-13T09:00:00Z' })]),
    );
    expect(diff.events).toEqual([
      { kind: 'flow-deactivated', flowName: 'Gone', versionNumber: 4 },
      {
        kind: 'flow-activated',
        flowName: 'New',
        versionNumber: 1,
        lastModifiedBy: 'Ada',
        lastModifiedDate: '2026-12-13T09:00:00Z',
      },
    ]);
  });

  it('carries who activated a Flow, from the audit trail, into its events', () => {
    const activated = {
      activatedBy: 'Ada',
      activatedAt: '2026-12-13T09:00:00.000Z',
      activatedByDelegate: 'ops@example.com',
    };
    const diff = diffSnapshots(
      snapshot([flow('Changed', { versionNumber: 1 })]),
      snapshot([
        flow('Changed', { flowVersionId: '301000000000NEWAAA', versionNumber: 2, ...activated }),
        flow('New', { versionNumber: 1, activatedBy: 'Bo', activatedAt: '2026-12-13T10:00:00.000Z' }),
      ]),
    );
    expect(diff.events).toEqual([
      { kind: 'version-changed', flowName: 'Changed', fromVersion: 1, toVersion: 2, ...activated },
      {
        kind: 'flow-activated',
        flowName: 'New',
        versionNumber: 1,
        activatedBy: 'Bo',
        activatedAt: '2026-12-13T10:00:00.000Z',
      },
    ]);
  });

  it('marks a newly active counted Flow with no test as untested, but not a screen Flow', () => {
    const diff = diffSnapshots(
      snapshot([]),
      snapshot([
        flow('Untested', { covered: false }),
        flow('Screen', { processType: 'Flow', counted: false, covered: undefined }),
      ]),
    );
    expect(diff.events).toEqual([
      { kind: 'coverage-percent-changed', from: 100, to: 0 },
      { kind: 'flow-activated', flowName: 'Screen', versionNumber: 1 },
      { kind: 'flow-activated', flowName: 'Untested', versionNumber: 1, untested: true },
    ]);
  });

  it('marks a new version no test runs as untested, and uses the Salesforce percentage', () => {
    const before = snapshot([flow('Alpha', { covered: false })]);
    const after = snapshot([flow('Alpha', { flowVersionId: '301000000000NEWAAA', versionNumber: 2, covered: false })], {
      summary: { countedFlows: 1, coveredFlows: 0, coveragePercent: 0, coveredInactiveVersions: 1, screenFlows: 0 },
    });
    expect(
      diffSnapshots(
        { ...before, summary: { countedFlows: 1, coveredFlows: 0, coveragePercent: 0, screenFlows: 0 } },
        after,
      ).events,
    ).toEqual([
      { kind: 'coverage-percent-changed', from: 0, to: 50 },
      { kind: 'version-changed', flowName: 'Alpha', fromVersion: 1, toVersion: 2, untested: true },
    ]);
  });

  it('says whether a new version changed content, and treats 15- and 18-character IDs as the same version', () => {
    const before = flow('Alpha', { flowVersionId: '301000000000AlpAAA', fingerprintHash: 'same' });
    const reactivated = flow('Alpha', { flowVersionId: '301000000000Alp', fingerprintHash: 'same' });
    expect(diffSnapshots(snapshot([before]), snapshot([reactivated])).events).toEqual([]);

    const sameContent = flow('Alpha', {
      flowVersionId: '301000000000BBBAAA',
      versionNumber: 2,
      fingerprintHash: 'same',
    });
    expect(diffSnapshots(snapshot([before]), snapshot([sameContent])).events).toEqual([
      { kind: 'version-changed', flowName: 'Alpha', fromVersion: 1, toVersion: 2, contentChanged: false },
    ]);
  });

  it('reports coverage lost without a version change, and no element change across versions', () => {
    expect(diffSnapshots(snapshot([flow('Alpha')]), snapshot([flow('Alpha', { covered: false })])).events).toEqual([
      { kind: 'coverage-lost', flowName: 'Alpha', versionChanged: false },
    ]);
    const newVersion = flow('Alpha', { flowVersionId: '301000000000NEWAAA', versionNumber: 2, elementsCovered: 2 });
    expect(diffSnapshots(snapshot([flow('Alpha')]), snapshot([newVersion])).events).toEqual([
      { kind: 'version-changed', flowName: 'Alpha', fromVersion: 1, toVersion: 2 },
    ]);
  });

  it('leaves coverage of screen Flows and Flows that stopped counting alone', () => {
    const screen = flow('Screen', { processType: 'Flow', counted: false, covered: undefined });
    expect(diffSnapshots(snapshot([flow('Screen')]), snapshot([screen])).events).toEqual([]);
  });

  it('refuses to compare snapshots of different orgs', () => {
    expect(() => diffSnapshots(snapshot([]), snapshot([], { org: { orgId: 'OTHER' } }))).toThrow(
      /different orgs \(00Dgw000004j566EAA and OTHER\)/,
    );
  });
});

describe('readSnapshots', () => {
  it('reads one org oldest first, and refuses a newer schema than it understands', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sf-flow-coverage-ledger-'));
    try {
      mkdirSync(join(dir, ORG));
      writeFileSync(join(dir, ORG, 'b.json'), JSON.stringify(snapshot([], { takenAt: '2026-12-14T00:00:00.000Z' })));
      writeFileSync(join(dir, ORG, 'a.json'), JSON.stringify(snapshot([], { takenAt: '2026-12-15T00:00:00.000Z' })));
      writeFileSync(join(dir, ORG, 'notes.txt'), 'not a snapshot');
      expect((await readSnapshots(dir, ORG)).map((s) => s.takenAt)).toEqual([
        '2026-12-14T00:00:00.000Z',
        '2026-12-15T00:00:00.000Z',
      ]);

      writeFileSync(join(dir, ORG, 'c.json'), JSON.stringify({ schemaVersion: 2 }));
      await expect(readSnapshots(dir, ORG)).rejects.toThrow(
        /schema version 2, but this version of sf-flow-coverage reads up to 1/,
      );
      writeFileSync(join(dir, ORG, 'c.json'), JSON.stringify({}));
      await expect(readSnapshots(dir, ORG)).rejects.toThrow(/schema version undefined/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
