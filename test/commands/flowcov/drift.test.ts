import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestContext } from '@salesforce/core/testSetup';
import { stubSfCommandUx } from '@salesforce/sf-plugins-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import FlowcovDrift from '../../../src/commands/flowcov/drift.js';

const LEDGER = resolve('test/fixtures/ledger');
const PROJECT = resolve('test/fixtures/org-project');
const ORG = '00Dgw000004j566EAA';
const FIRST = '2026-12-13T01-03-12Z.json';

// Command runs load oclif config on first use, which can take longer than Vitest's default 5s.
describe('flowcov drift', { timeout: 30_000 }, () => {
  const $$ = new TestContext({ setup: false });
  let ux: ReturnType<typeof stubSfCommandUx>;
  let dir: string;
  const logged = (): string =>
    [...ux.log.getCalls(), ...ux.warn.getCalls()].flatMap((c: { args: unknown[] }) => c.args).join('\n');
  const tableRows = (): Array<Record<string, unknown>> =>
    ux.table
      .getCalls()
      .flatMap((c: { args: unknown[] }) => (c.args[0] as { data: Array<Record<string, unknown>> }).data);

  beforeEach(() => {
    $$.init();
    ux = stubSfCommandUx($$.SANDBOX);
    dir = mkdtempSync(join(tmpdir(), 'sf-flow-coverage-drift-cmd-'));
    process.exitCode = undefined;
  });

  afterEach(() => {
    $$.restore();
    rmSync(dir, { recursive: true, force: true });
    process.exitCode = undefined;
  });

  it("compares the ledger's only org with the project's Flow files", async () => {
    const result = await FlowcovDrift.run(['--ledger-dir', LEDGER, '--project-dir', PROJECT]);
    expect(result.drifted).toBe(true);
    expect(result.counts).toMatchObject({ matches: 1, differs: 2 });
    expect(logged()).toContain('Drift found: org 00Dgw000004j566EAA (snapshot 2026-12-13 01:05:00 UTC)');
    expect(tableRows().map((r) => r.Flow)).toEqual(['Flowcov_Account_Partial', 'Flowcov_Contact_Full']);
    expect(process.exitCode).toBeUndefined();
  });

  it('exits with code 1 on drift with --fail-on-drift, and prints Markdown', async () => {
    await FlowcovDrift.run([
      '--ledger-dir',
      LEDGER,
      '--project-dir',
      PROJECT,
      '--fail-on-drift',
      '--output-format',
      'markdown',
    ]);
    expect(process.exitCode).toBe(1);
    expect(logged()).toContain('## Flow drift');
    expect(tableRows()).toEqual([]);
  });

  it("doesn't fail when the org runs what's in source", async () => {
    // The fixture ledger's first snapshot was taken right after the fixture source was deployed.
    mkdirSync(join(dir, ORG));
    cpSync(join(LEDGER, ORG, FIRST), join(dir, ORG, FIRST));
    const result = await FlowcovDrift.run(['--ledger-dir', dir, '--project-dir', PROJECT, '--fail-on-drift']);
    expect(result.drifted).toBe(false);
    expect(process.exitCode).toBeUndefined();
    expect(tableRows()).toEqual([]);
  });

  it('compares two orgs with --compare-org-id', async () => {
    cpSync(join(LEDGER, ORG), join(dir, ORG), { recursive: true });
    const first = JSON.parse(readFileSync(join(LEDGER, ORG, FIRST), 'utf8'));
    mkdirSync(join(dir, '00DPROD'));
    writeFileSync(join(dir, '00DPROD', FIRST), JSON.stringify({ ...first, org: { orgId: '00DPROD' } }));

    const result = await FlowcovDrift.run(['--ledger-dir', dir, '--org-id', ORG, '--compare-org-id', '00DPROD']);
    expect(result.against).toMatchObject({ kind: 'org', orgId: '00DPROD' });
    expect(result.flows.filter((f) => f.status === 'differs').map((f) => f.flowName)).toEqual([
      'Flowcov_Account_Partial',
      'Flowcov_Contact_Full',
    ]);
    await expect(FlowcovDrift.run(['--ledger-dir', dir, '--org-id', ORG, '--compare-org-id', ORG])).rejects.toThrow(
      '--compare-org-id is the same org as --org-id',
    );
    await expect(FlowcovDrift.run(['--ledger-dir', dir])).rejects.toThrow('holds more than one org');
  });

  it('explains an empty ledger, a missing org, and an org with no snapshots', async () => {
    await expect(FlowcovDrift.run(['--ledger-dir', dir])).rejects.toThrow('has no org folders');
    await expect(FlowcovDrift.run(['--ledger-dir', dir, '--org-id', '00DMISSING'])).rejects.toThrow(
      'The ledger has no snapshots of org 00DMISSING.',
    );
    mkdirSync(join(dir, ORG));
    await expect(FlowcovDrift.run(['--ledger-dir', dir])).rejects.toThrow('The ledger has no snapshots of org');
    writeFileSync(join(dir, ORG, 'bad.json'), '{ not json');
    await expect(FlowcovDrift.run(['--ledger-dir', dir])).rejects.toThrow(/Expected property name/);
  });
});
