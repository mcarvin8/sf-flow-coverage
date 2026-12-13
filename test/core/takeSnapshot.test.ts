import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Connection } from '@salesforce/core';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { takeSnapshot } from '../../src/core/takeSnapshot.js';
import { coverage } from '../helpers.js';

const audit = vi.hoisted(() => ({ fails: false }));

vi.mock('../../src/core/toolingQuery.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/core/toolingQuery.js')>()),
  toolingQuery: () => async () => [],
  dataQuery: () => async (soql: string) => {
    if (!soql.includes('SetupAuditTrail')) return [{ IsSandbox: true }];
    if (audit.fails) throw new Error('no access');
    return [
      {
        Display: 'Activated flow version #2 "A" for flow with Unique Name "A"',
        CreatedDate: '2026-12-13T01:52:15.000+0000',
        CreatedBy: { Name: 'Ada' },
      },
    ];
  },
}));

vi.mock('../../src/core/orgCoverageSource.js', () => ({
  OrgCoverageSource: class {
    public async listActiveCountedFlows() {
      return [coverage('A', { versionNumber: 2 })];
    }
    public async getFlowFingerprint() {
      return { processType: 'AutoLaunchedFlow', filters: [], elements: ['a:b'] };
    }
  },
}));

describe('takeSnapshot', () => {
  const dirs: string[] = [];
  const tempDir = () => {
    const dir = mkdtempSync(join(tmpdir(), 'flowcov-take-'));
    dirs.push(dir);
    return dir;
  };
  const connection = { instanceUrl: 'https://example.my.salesforce.com' } as Connection;

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
    audit.fails = false;
  });

  it('saves a manual snapshot with fingerprints and activations unless told otherwise', async () => {
    const ledger = tempDir();
    const { snapshot, file, activationsError } = await takeSnapshot({
      connection,
      org: { orgId: '00D000000000001', username: 'ada@example.com' },
      ledgerDir: ledger,
      projectDir: tempDir(),
    });
    expect(snapshot).toMatchObject({
      trigger: 'manual',
      org: { orgId: '00D000000000001', instanceUrl: 'https://example.my.salesforce.com', isSandbox: true },
    });
    expect(snapshot.tool).toMatch(/^sf-flow-coverage@\d/);
    expect(snapshot.flows[0].fingerprintHash).toBeDefined();
    expect(snapshot.flows[0].activatedBy).toBe('Ada');
    expect(file.startsWith(join(ledger, '00D000000000001'))).toBe(true);
    expect(JSON.parse(readFileSync(file, 'utf8')).trigger).toBe('manual');
    expect(activationsError).toBeUndefined();
  });

  it('skips fingerprints and activations when asked, and reports an unreadable audit trail', async () => {
    const skipped = await takeSnapshot({
      connection,
      org: { orgId: '00D000000000001' },
      ledgerDir: tempDir(),
      projectDir: tempDir(),
      trigger: 'ci',
      fingerprints: false,
      activations: false,
    });
    expect(skipped.snapshot.trigger).toBe('ci');
    expect(skipped.snapshot.flows[0].fingerprintHash).toBeUndefined();
    expect(skipped.snapshot.flows[0].activatedBy).toBeUndefined();

    audit.fails = true;
    const unread = await takeSnapshot({
      connection,
      org: { orgId: '00D000000000001' },
      ledgerDir: tempDir(),
      projectDir: tempDir(),
    });
    expect(unread.activationsError).toBe('no access');
    expect(unread.snapshot.flows[0].activatedBy).toBeUndefined();
  });
});
