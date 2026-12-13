import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestContext } from '@salesforce/core/testSetup';
import { stubSfCommandUx } from '@salesforce/sf-plugins-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import FlowcovHistory from '../../../src/commands/flowcov/history.js';

const LEDGER = resolve('test/fixtures/ledger');
const ORG = '00Dgw000004j566EAA';

// Command runs load oclif config on first use, which can take longer than Vitest's default 5s.
describe('flowcov history', { timeout: 30_000 }, () => {
  const $$ = new TestContext({ setup: false });
  let ux: ReturnType<typeof stubSfCommandUx>;
  let dir: string;
  const logged = (): string =>
    ux.log
      .getCalls()
      .flatMap((c: { args: unknown[] }) => c.args)
      .join('\n');

  beforeEach(() => {
    $$.init();
    ux = stubSfCommandUx($$.SANDBOX);
    dir = mkdtempSync(join(tmpdir(), 'sf-flow-coverage-history-'));
    process.exitCode = undefined;
  });

  afterEach(() => {
    $$.restore();
    rmSync(dir, { recursive: true, force: true });
    process.exitCode = undefined;
  });

  it("shows the ledger's only org without --org-id", async () => {
    const result = await FlowcovHistory.run(['--ledger-dir', LEDGER]);
    expect(result.orgId).toBe(ORG);
    expect(result.snapshots).toBe(6);
    expect(result.diffs).toHaveLength(5);
    expect(result.alerts).toEqual([]);
    expect(logged()).toContain('2026-12-13 01:05:00 UTC (manual, commit 7c0ad78)');
    expect(process.exitCode).toBeUndefined();
  });

  it('fails on alerts in the latest change only, with --fail-on', async () => {
    // The latest change is the hotfix: coverage lost and dropped. Older changes don't alert.
    const result = await FlowcovHistory.run([
      '--ledger-dir',
      LEDGER,
      '--fail-on',
      'coverage-lost',
      '--fail-on',
      'coverage-dropped',
    ]);
    expect(result.alerts.map((a) => a.alert)).toEqual(['coverage-dropped', 'coverage-lost']);
    expect(process.exitCode).toBe(1);
    expect(ux.warn.getCalls().flatMap((c: { args: unknown[] }) => c.args)).toEqual([
      'coverage-dropped: Org-wide Flow coverage went from 100% to 66.7%.',
      expect.stringContaining('coverage-lost: Flowcov_Contact_Full lost its coverage'),
    ]);

    // The hotfix activated an untested version 2: that alerts too.
    process.exitCode = undefined;
    const untested = await FlowcovHistory.run(['--ledger-dir', LEDGER, '--fail-on', 'untested-activation']);
    expect(untested.alerts.map((a) => [a.alert, a.event.kind])).toEqual([['untested-activation', 'version-changed']]);

    process.exitCode = undefined;
    const quiet = await FlowcovHistory.run(['--ledger-dir', LEDGER, '--fail-on', 'flow-deactivated']);
    expect(quiet.alerts).toEqual([]);
    expect(process.exitCode).toBeUndefined();

    await FlowcovHistory.run(['--ledger-dir', LEDGER, '--fail-on', 'coverage-lost', '--output-format', 'markdown']);
    expect(logged()).toContain('> [!CAUTION]');
  });

  it('prints Markdown, and picks an org with --org-id', async () => {
    cpSync(join(LEDGER, ORG), join(dir, ORG), { recursive: true });
    mkdirSync(join(dir, '00DOTHER'));
    await FlowcovHistory.run(['--ledger-dir', dir, '--org-id', ORG, '--output-format', 'markdown']);
    expect(logged()).toContain('## Flow coverage history');
    await expect(FlowcovHistory.run(['--ledger-dir', dir])).rejects.toThrow(
      `${dir} holds more than one org (00DOTHER, ${ORG}). Choose one with --org-id.`,
    );
  });

  it('says when there are too few snapshots, or none for the org', async () => {
    mkdirSync(join(dir, ORG));
    writeFileSync(join(dir, ORG, 'only.json'), JSON.stringify({ schemaVersion: 1, takenAt: 'x' }));
    const result = await FlowcovHistory.run(['--ledger-dir', dir]);
    expect(result).toEqual({ orgId: ORG, snapshots: 1, diffs: [], alerts: [] });
    expect(logged()).toContain('The ledger has 1 snapshot(s) of org 00Dgw000004j566EAA. History needs at least two');
    await expect(FlowcovHistory.run(['--ledger-dir', dir, '--org-id', '00DMISSING'])).rejects.toThrow(
      'The ledger has no snapshots of org 00DMISSING.',
    );
  });

  it('asks for a snapshot first when the ledger is empty, and passes other read errors on', async () => {
    await expect(FlowcovHistory.run(['--ledger-dir', dir])).rejects.toThrow('has no org folders');
    mkdirSync(join(dir, ORG));
    writeFileSync(join(dir, ORG, 'bad.json'), '{ not json');
    await expect(FlowcovHistory.run(['--ledger-dir', dir])).rejects.toThrow(/Expected property name/);
  });
});
