import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  type DriftAgainst,
  driftBetweenOrgs,
  driftFromSource,
  driftMarkdown,
  driftRows,
  driftStatusLabel,
  driftSummary,
  readSourceFlows,
  type SourceFlow,
} from '../../src/core/drift.js';
import { type LedgerFlow, type LedgerSnapshot, readSnapshots } from '../../src/core/ledger.js';

const LEDGER = resolve('test/fixtures/ledger');
const ORG = '00Dgw000004j566EAA';
const SOURCE: DriftAgainst = { kind: 'source', projectDir: 'force-app-project', commit: 'abcdef1234567890' };

describe('driftFromSource on a real ledger', () => {
  it("finds the Flows the org changed since the fixture's source was deployed", async () => {
    // The fixture source is what was first deployed; the latest snapshot is after the Partial Flow
    // was saved as version 2 and an uncommitted hotfix was deployed to the Contact Flow.
    const latest = (await readSnapshots(LEDGER, ORG)).at(-1) as LedgerSnapshot;
    const { flows, warnings } = await readSourceFlows(resolve('test/fixtures/org-project'));
    const drift = driftFromSource(latest, flows, SOURCE, warnings);
    expect(drift.drifted).toBe(true);
    expect(drift.flows.map((f) => [f.flowName, f.status])).toEqual([
      ['Flowcov_Account_Partial', 'differs'],
      ['Flowcov_Case_Untested', 'matches'],
      ['Flowcov_Contact_Full', 'differs'],
    ]);
    expect(drift.flows[0]).toMatchObject({
      versionNumber: 2,
      lastModifiedBy: 'User User',
      path: 'force-app/main/default/flows/Flowcov_Account_Partial.flow-meta.xml',
    });
    expect(drift.counts).toMatchObject({ matches: 1, differs: 2 });
    expect(drift.warnings).toEqual([
      'The snapshot was taken at commit 7c0ad78, but the source is at abcdef1. Flows changed between them show as drift until the org is deployed and snapshotted again.',
    ]);
  });
});

const flow = (flowName: string, overrides: Partial<LedgerFlow> = {}): LedgerFlow => ({
  flowName,
  flowVersionId: `301${flowName}`,
  versionNumber: 1,
  processType: 'AutoLaunchedFlow',
  counted: true,
  covered: true,
  fingerprintHash: `hash-${flowName}`,
  ...overrides,
});

const snapshot = (flows: LedgerFlow[], orgId = ORG): LedgerSnapshot => ({
  schemaVersion: 1,
  takenAt: '2026-12-13T05:00:00.000Z',
  trigger: 'scheduled',
  tool: 'sf-flow-coverage@0.15.0',
  org: { orgId },
  summary: { countedFlows: flows.length, coveredFlows: flows.length, coveragePercent: 100, screenFlows: 0 },
  flows,
});

const file = (name: string, overrides: Partial<SourceFlow> = {}): [string, SourceFlow] => [
  name,
  { path: `flows/${name}.flow-meta.xml`, active: true, hash: `hash-${name}`, ...overrides },
];

describe('driftFromSource', () => {
  it('sorts each Flow into matches, differs, no source file, or not active in the org', () => {
    const drift = driftFromSource(
      snapshot([
        flow('Same'),
        flow('Changed'),
        flow('Org_Only'),
        flow('pkg__Managed'),
        flow('Unhashed', { fingerprintHash: undefined }),
      ]),
      new Map([
        file('Same'),
        file('Changed', { hash: 'other' }),
        file('Source_Only'),
        file('Draft_Only', { active: false }),
        file('Unhashed'),
      ]),
      SOURCE,
    );
    expect(drift.flows.map((f) => [f.flowName, f.status])).toEqual([
      ['Changed', 'differs'],
      ['Org_Only', 'only-in-org'],
      ['Same', 'matches'],
      ['Source_Only', 'only-in-source'],
      ['Unhashed', 'unknown'],
    ]);
    expect(drift.counts).toEqual({
      matches: 1,
      differs: 1,
      'only-in-org': 1,
      'only-in-source': 1,
      'only-in-other-org': 0,
      unknown: 1,
    });
    expect(drift.warnings).toEqual([
      "1 Flow(s) couldn't be compared: the snapshot has no content hashes (taken with --no-fingerprints).",
    ]);
  });

  it("warns when the snapshot's commit differs from the source's, without changing the caller's warnings", () => {
    const given = ['from reading files'];
    const taken = { ...snapshot([flow('Same')]), git: { commit: 'a'.repeat(40) } };
    const drift = driftFromSource(
      taken,
      new Map([file('Same')]),
      { kind: 'source', projectDir: '.', commit: 'b'.repeat(40) },
      given,
    );
    expect(drift.warnings).toEqual([
      'from reading files',
      'The snapshot was taken at commit aaaaaaa, but the source is at bbbbbbb. Flows changed between them show as drift until the org is deployed and snapshotted again.',
    ]);
    expect(given).toEqual(['from reading files']);
    const same = driftFromSource(taken, new Map([file('Same')]), {
      kind: 'source',
      projectDir: '.',
      commit: 'a'.repeat(40),
    });
    expect(same.warnings).toEqual([]);
  });

  it("isn't drift when everything matches, or can't be compared", () => {
    const drift = driftFromSource(
      snapshot([flow('Same'), flow('Unhashed', { fingerprintHash: undefined })]),
      new Map([file('Same'), file('Unhashed')]),
      SOURCE,
    );
    expect(drift.drifted).toBe(false);
  });
});

describe('readSourceFlows', () => {
  it("reads each Flow file with its hash and status, and warns about files it can't read", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sf-flow-coverage-drift-'));
    try {
      const flows = join(dir, 'force-app', 'flows');
      mkdirSync(flows, { recursive: true });
      const xml = (status?: string) =>
        `<?xml version="1.0" encoding="UTF-8"?><Flow xmlns="http://soap.sforce.com/2006/04/metadata"><processType>AutoLaunchedFlow</processType>${status ? `<status>${status}</status>` : ''}</Flow>`;
      writeFileSync(join(flows, 'Active.flow-meta.xml'), xml('Active'));
      writeFileSync(join(flows, 'Draft.flow-meta.xml'), xml('Draft'));
      writeFileSync(join(flows, 'No_Status.flow-meta.xml'), xml());
      writeFileSync(join(flows, 'Broken.flow-meta.xml'), '<NotAFlow/>');
      const { flows: read, warnings } = await readSourceFlows(dir);
      expect([...read.keys()].sort()).toEqual(['Active', 'Draft', 'No_Status']);
      expect(read.get('Active')).toMatchObject({ path: 'force-app/flows/Active.flow-meta.xml', active: true });
      expect(read.get('Active')?.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(read.get('Draft')?.active).toBe(false);
      expect(read.get('No_Status')?.active).toBe(true);
      expect(warnings).toEqual([expect.stringMatching(/^Skipped force-app\/flows\/Broken\.flow-meta\.xml: /)]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('driftBetweenOrgs', () => {
  it('compares the latest snapshots of two orgs', () => {
    const drift = driftBetweenOrgs(
      snapshot([
        flow('Same'),
        flow('Changed', { versionNumber: 3 }),
        flow('Here_Only'),
        flow('Unhashed', { fingerprintHash: undefined }),
      ]),
      snapshot(
        [
          flow('Same'),
          flow('Changed', { versionNumber: 2, fingerprintHash: 'other' }),
          flow('There_Only', { versionNumber: 5 }),
          flow('Unhashed'),
        ],
        '00DPROD',
      ),
    );
    expect(drift.against).toEqual({ kind: 'org', orgId: '00DPROD', takenAt: '2026-12-13T05:00:00.000Z' });
    expect(drift.flows.map((f) => [f.flowName, f.status, f.versionNumber, f.otherVersionNumber])).toEqual([
      ['Changed', 'differs', 3, 2],
      ['Here_Only', 'only-in-org', 1, undefined],
      ['Same', 'matches', 1, 1],
      ['There_Only', 'only-in-other-org', undefined, 5],
      ['Unhashed', 'unknown', 1, 1],
    ]);
    expect(drift.drifted).toBe(true);
    expect(drift.warnings).toHaveLength(1);
    expect(driftBetweenOrgs(snapshot([flow('Same')]), snapshot([flow('Same')], '00DPROD')).warnings).toEqual([]);
  });
});

describe('drift report', () => {
  const source = driftFromSource(
    snapshot([
      flow('Changed', { lastModifiedBy: 'Ada', lastModifiedDate: '2026-12-13T09:00:00.000+0000' }),
      flow('Org_Only'),
      flow('Unhashed', { fingerprintHash: undefined }),
    ]),
    new Map([file('Changed', { hash: 'other' }), file('Source_Only'), file('Unhashed')]),
    SOURCE,
  );

  it('labels each status for the kind of comparison', () => {
    const org: DriftAgainst = { kind: 'org', orgId: '00DPROD', takenAt: '2026-12-13T05:00:00.000Z' };
    expect(driftStatusLabel('matches', SOURCE)).toBe('Matches');
    expect(driftStatusLabel('differs', SOURCE)).toBe('Differs from source');
    expect(driftStatusLabel('differs', org)).toBe('Differs between orgs');
    expect(driftStatusLabel('only-in-org', SOURCE)).toBe('Active, no source file');
    expect(driftStatusLabel('only-in-org', org)).toBe('Active only in this org');
    expect(driftStatusLabel('only-in-source', SOURCE)).toBe('In source as Active, not active in the org');
    expect(driftStatusLabel('only-in-other-org', org)).toBe('Active only in 00DPROD');
    expect(driftStatusLabel('only-in-other-org', SOURCE)).toBe('Active only in the other org');
    expect(driftStatusLabel('unknown', SOURCE)).toBe('Not compared (no content hash)');
  });

  it('summarizes what was compared, with a count per status', () => {
    expect(driftSummary(source)).toBe(
      'Drift found: org 00Dgw000004j566EAA (snapshot 2026-12-13 05:00:00 UTC) compared with source in force-app-project at commit abcdef1. 1 differ from source, 1 active with no source file, 1 Active in source but not in the org, 1 not compared.',
    );
    const none = driftFromSource(snapshot([]), new Map(), { kind: 'source', projectDir: '.' });
    expect(driftSummary(none)).toBe(
      'No drift: org 00Dgw000004j566EAA (snapshot 2026-12-13 05:00:00 UTC) compared with source. No Flows to compare.',
    );
    const orgs = driftBetweenOrgs(
      snapshot([flow('Same'), flow('Changed'), flow('Here')]),
      snapshot([flow('Same'), flow('Changed', { fingerprintHash: 'x' }), flow('There')], '00DPROD'),
    );
    expect(driftSummary(orgs)).toBe(
      'Drift found: org 00Dgw000004j566EAA (snapshot 2026-12-13 05:00:00 UTC) compared with org 00DPROD (snapshot 2026-12-13 05:00:00 UTC). 1 match, 1 differ, 1 active only in this org, 1 active only in the other org.',
    );
    expect(driftRows(orgs)[0]).toEqual({
      Flow: 'Changed',
      Drift: 'Differs between orgs',
      Version: '1',
      'Other Version': '1',
      'Last Saved By': '',
      'Last Saved': '',
    });
  });

  it('lists the Flows that drifted in Markdown, with the warnings', () => {
    const markdown = driftMarkdown(source);
    expect(markdown).toContain('## Flow drift\n\nDrift found: org `00Dgw000004j566EAA`');
    expect(markdown).toContain('source in `force-app-project` at commit `abcdef1`');
    expect(markdown).toContain('| Flow | Drift | Version | Last Saved By | Last Saved |');
    expect(markdown).toContain('| `Changed` | Differs from source | 1 | Ada | 2026-12-13 |');
    expect(markdown).toContain('| `Source_Only` | In source as Active, not active in the org |  |  |  |');
    expect(markdown).toContain("> [!WARNING]\n> - 1 Flow(s) couldn't be compared");
    const piped = driftMarkdown(
      driftFromSource(
        snapshot([flow('Changed', { lastModifiedBy: 'Ada | Ops' })]),
        new Map([file('Changed', { hash: 'x' })]),
        SOURCE,
      ),
    );
    expect(piped).toContain('| Ada \\| Ops |');
    const clean = driftMarkdown(driftFromSource(snapshot([flow('Same')]), new Map([file('Same')]), SOURCE));
    expect(clean).not.toContain('|');
    expect(clean).not.toContain('WARNING');
  });
});
