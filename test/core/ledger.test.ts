import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type FlowFingerprint, fingerprintFromMetadata, fingerprintFromXml } from '../../src/core/flowFingerprint.js';
import {
  buildSnapshot,
  fingerprintHash,
  flowVersionAudit,
  LEDGER_SCHEMA_VERSION,
  type LedgerSnapshot,
  snapshotPath,
  writeSnapshot,
} from '../../src/core/ledger.js';
import type { CoverageSource } from '../../src/core/types.js';
import { coverage, fakeSource, readFlowFixture } from '../helpers.js';

const ORG = { orgId: '00D000000000001AAA', username: 'admin@example.com' };
const NOW = new Date('2026-12-13T00:30:05.123Z');

const fingerprint = (overrides: Partial<FlowFingerprint> = {}): FlowFingerprint => ({
  processType: 'AutoLaunchedFlow',
  filters: [],
  elements: ['assignments:A'],
  ...overrides,
});

describe('fingerprintHash', () => {
  it('is the same for the source file and the org copy of a Flow', async () => {
    const xml = await readFlowFixture('Calculate_Discount');
    const fromXml = fingerprintFromXml(xml);
    expect(fingerprintHash(fromXml)).toMatch(/^[0-9a-f]{64}$/);
    // Key order doesn't change the hash.
    const reordered = Object.fromEntries(Object.entries(fromXml).reverse()) as FlowFingerprint;
    expect(fingerprintHash(reordered)).toBe(fingerprintHash(fromXml));
  });

  it('changes when the content changes', () => {
    expect(fingerprintHash(fingerprint())).not.toBe(fingerprintHash(fingerprint({ elements: ['assignments:B'] })));
    expect(fingerprintHash(fingerprint({ object: undefined }))).toBe(fingerprintHash(fingerprint()));
  });

  it('matches between XML and Tooling API metadata for the same Flow', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Flow xmlns="http://soap.sforce.com/2006/04/metadata">
    <assignments><name>A</name><label>A</label><locationX>10</locationX></assignments>
    <label>Thing</label>
    <processType>AutoLaunchedFlow</processType>
</Flow>`;
    const metadata = {
      assignments: [{ name: 'A', label: 'A', locationX: 50 }],
      label: 'Thing',
      processType: 'AutoLaunchedFlow',
    };
    expect(fingerprintHash(fingerprintFromMetadata(metadata))).toBe(fingerprintHash(fingerprintFromXml(xml)));
  });
});

describe('buildSnapshot', () => {
  const source = (overrides: Partial<CoverageSource> = {}): CoverageSource => ({
    ...fakeSource([
      coverage('Zeta_Flow', { flowVersionId: '301000000000ZETA' }),
      coverage('Alpha_Flow', {
        covered: false,
        tests: [],
        processType: 'Workflow',
      }),
      coverage('Beta_Flow', {
        flowVersionId: '301000000000BETA',
        tests: [
          { className: 'Z_Test', methodName: 'b' },
          { className: 'A_Test', methodName: 'z' },
          { className: 'A_Test', methodName: 'a' },
        ],
      }),
    ]),
    ...overrides,
  });

  it('records every active Flow sorted by name, with org-wide coverage', async () => {
    const snapshot = await buildSnapshot({
      source: source({
        listActiveScreenFlows: async () => [
          { flowName: 'Intake_Screen', flowVersionId: '301SCREEN', versionNumber: 2 },
        ],
        countCoveredInactiveVersions: async () => 1,
      }),
      org: ORG,
      tool: 'sf-flow-coverage@1.0.0',
      gitCommit: 'abc123',
      trigger: 'ci',
      now: NOW,
    });
    expect(snapshot).toMatchObject({
      schemaVersion: LEDGER_SCHEMA_VERSION,
      takenAt: '2026-12-13T00:30:05.123Z',
      trigger: 'ci',
      tool: 'sf-flow-coverage@1.0.0',
      org: ORG,
      git: { commit: 'abc123' },
      summary: { countedFlows: 3, coveredFlows: 2, coveragePercent: 66.7, coveredInactiveVersions: 1, screenFlows: 1 },
    });
    expect(snapshot.flows.map((f) => f.flowName)).toEqual(['Alpha_Flow', 'Beta_Flow', 'Intake_Screen', 'Zeta_Flow']);
    expect(snapshot.flows[0]).toMatchObject({ processType: 'Workflow', counted: true, covered: false });
    // No element counts for an uncovered version: Salesforce reports none until a test runs it.
    for (const key of ['elementsCovered', 'elementsTotal', 'elementCoveragePercent', 'coveredElementNames']) {
      expect(snapshot.flows[0]).not.toHaveProperty(key);
    }
    expect(snapshot.flows[1]).toMatchObject({ covered: true, elementsCovered: 4, elementsTotal: 5 });
    expect(snapshot.flows[1].tests).toEqual([
      { className: 'A_Test', methodName: 'a' },
      { className: 'A_Test', methodName: 'z' },
      { className: 'Z_Test', methodName: 'b' },
    ]);
    expect(snapshot.flows[2]).toEqual({
      flowName: 'Intake_Screen',
      flowVersionId: '301SCREEN',
      versionNumber: 2,
      processType: 'Flow',
      counted: false,
    });
    expect(snapshot.flows.every((f) => f.fingerprintHash === undefined)).toBe(true);
  });

  it('leaves out git, defaults the trigger, and reports 0% for an org without counted Flows', async () => {
    const snapshot = await buildSnapshot({ source: fakeSource([]), org: ORG, tool: 't' });
    expect(snapshot.git).toBeUndefined();
    expect(snapshot.trigger).toBe('manual');
    expect(snapshot.summary).toEqual({
      countedFlows: 0,
      coveredFlows: 0,
      coveragePercent: 0,
      coveredInactiveVersions: undefined,
      screenFlows: 0,
    });
    expect(Number.isNaN(Date.parse(snapshot.takenAt))).toBe(false);
  });

  it('adds last-modified details and content hashes when asked', async () => {
    const getFlowFingerprint = vi.fn(async (id: string) =>
      id === '301000000000BETA' ? undefined : fingerprint({ elements: [id] }),
    );
    const versionAudit = vi.fn(async (ids: string[]) => new Map([[ids[0].slice(0, 15), { lastModifiedBy: 'Ada' }]]));
    const snapshot = await buildSnapshot({
      source: source({ getFlowFingerprint }),
      org: ORG,
      tool: 't',
      fingerprints: true,
      versionAudit,
    });
    expect(versionAudit).toHaveBeenCalledOnce();
    expect(snapshot.flows[0].lastModifiedBy).toBe('Ada');
    expect(snapshot.flows[2].lastModifiedBy).toBeUndefined();
    expect(getFlowFingerprint).toHaveBeenCalledTimes(3);
    const zeta = snapshot.flows.find((f) => f.flowName === 'Zeta_Flow');
    expect(zeta?.fingerprintHash).toBe(fingerprintHash(fingerprint({ elements: [zeta?.flowVersionId ?? ''] })));
    expect(snapshot.flows.find((f) => f.flowName === 'Beta_Flow')?.fingerprintHash).toBeUndefined();
  });

  it("skips the audit for an empty org and hashes nothing when the source can't read content", async () => {
    const versionAudit = vi.fn();
    await buildSnapshot({ source: fakeSource([]), org: ORG, tool: 't', versionAudit });
    expect(versionAudit).not.toHaveBeenCalled();
    const snapshot = await buildSnapshot({ source: source(), org: ORG, tool: 't', fingerprints: true });
    expect(snapshot.flows.every((f) => f.fingerprintHash === undefined)).toBe(true);
  });
});

describe('snapshotPath and writeSnapshot', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const snapshot = async (): Promise<LedgerSnapshot> =>
    buildSnapshot({ source: fakeSource([coverage('A')]), org: ORG, tool: 't', now: NOW });

  it('names the file by org ID and time, without colons or milliseconds', async () => {
    expect(snapshotPath(await snapshot())).toBe(join(ORG.orgId, '2026-12-13T00-30-05Z.json'));
  });

  it('writes formatted JSON and never overwrites an earlier snapshot', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'flow-ledger-'));
    dirs.push(dir);
    const saved = await snapshot();
    const file = await writeSnapshot(dir, saved);
    expect(file).toBe(join(dir, ORG.orgId, '2026-12-13T00-30-05Z.json'));
    const text = readFileSync(file, 'utf8');
    expect(text.endsWith('}\n')).toBe(true);
    expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(saved)));
    await expect(writeSnapshot(dir, saved)).rejects.toThrow(/EEXIST/);
  });
});

describe('flowVersionAudit', () => {
  it('reads names in chunks of 200, keyed by the 15-character ID', async () => {
    const ids = Array.from({ length: 201 }, (_, i) => `301${String(i).padStart(12, '0')}AAA`);
    const query = vi.fn(async (soql: string) =>
      soql.includes("'301000000000000AAA'")
        ? [
            {
              Id: '301000000000000AAA',
              LastModifiedDate: '2026-12-01T00:00:00.000+0000',
              LastModifiedBy: { Name: 'Ada' },
            },
          ]
        : [],
    );
    const audit = await flowVersionAudit(query as never)(ids);
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain('LastModifiedBy.Name');
    expect(audit.get('301000000000000')).toEqual({
      lastModifiedDate: '2026-12-01T00:00:00.000+0000',
      lastModifiedBy: 'Ada',
    });
  });

  it('falls back to user IDs, then to nothing, when queries fail', async () => {
    const query = vi
      .fn()
      .mockRejectedValueOnce(new Error('No such relationship'))
      .mockResolvedValueOnce([{ Id: '301000000000001AAA', LastModifiedById: '005X', LastModifiedDate: null }]);
    const audit = await flowVersionAudit(query)(["301000000000001AAA'; --"]);
    expect(query.mock.calls[1][0]).toContain("IN ('301000000000001AAA')");
    expect(audit.get('301000000000001')).toEqual({ lastModifiedBy: '005X', lastModifiedDate: undefined });

    const failing = vi.fn().mockRejectedValue(new Error('down'));
    expect((await flowVersionAudit(failing)(['301000000000002AAA'])).size).toBe(0);
  });
});
