import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { TestContext } from '@salesforce/core/testSetup';
import { stubSfCommandUx } from '@salesforce/sf-plugins-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import FlowcovDashboard from '../../../src/commands/flowcov/dashboard.js';

const LEDGER = resolve('test/fixtures/ledger');
const PROJECT = resolve('test/fixtures/org-project');
const ORG = '00Dgw000004j566EAA';

// Command runs load oclif config on first use, which can take longer than Vitest's default 5s.
describe('flowcov dashboard', { timeout: 30_000 }, () => {
  const $$ = new TestContext({ setup: false });
  let ux: ReturnType<typeof stubSfCommandUx>;
  let dir: string;

  beforeEach(() => {
    $$.init();
    ux = stubSfCommandUx($$.SANDBOX);
    dir = mkdtempSync(join(tmpdir(), 'sf-flow-coverage-dashboard-'));
  });

  afterEach(() => {
    $$.restore();
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes index.html with drift against the project, when it has Flow files', async () => {
    const out = join(dir, 'site');
    const result = await FlowcovDashboard.run(['--ledger-dir', LEDGER, '--project-dir', PROJECT, '--output-dir', out]);
    expect(result).toEqual({
      file: join(out, 'index.html'),
      orgs: [{ orgId: ORG, snapshots: 6, coveragePercent: 66.7, drifted: true }],
    });
    const page = readFileSync(result.file, 'utf8');
    expect(page).toContain('Drift from source');
    expect(page).toContain('sf-flow-coverage@');
    expect(ux.warn.getCalls().flatMap((c: { args: unknown[] }) => c.args)).toEqual([
      // The fixture ledger's snapshot was taken at a fixed commit; the project is at whatever HEAD is.
      expect.stringMatching(
        new RegExp(`^${ORG}: The snapshot was taken at commit 7c0ad78, but the source is at [0-9a-f]{7}\.`),
      ),
    ]);
    expect(ux.logSuccess.getCalls().flatMap((c: { args: unknown[] }) => c.args)).toEqual([
      `Wrote a dashboard of 1 org(s) to ${join(out, 'index.html')}.`,
    ]);
  });

  it('leaves drift out with --no-drift, or when the project has no Flow files', async () => {
    const withoutDrift = await FlowcovDashboard.run([
      '--ledger-dir',
      LEDGER,
      '--project-dir',
      PROJECT,
      '--output-dir',
      join(dir, 'a'),
      '--no-drift',
      '--threshold',
      '60',
    ]);
    expect(withoutDrift.orgs[0]).not.toHaveProperty('drifted');
    const page = readFileSync(withoutDrift.file, 'utf8');
    expect(page).not.toContain('Drift from source');
    expect(page).toContain('60% to deploy as active');

    const noFlows = await FlowcovDashboard.run([
      '--ledger-dir',
      LEDGER,
      '--project-dir',
      dir,
      '--output-dir',
      join(dir, 'b'),
    ]);
    expect(noFlows.orgs[0]).not.toHaveProperty('drifted');
  });

  it('warns about unreadable Flow files, skips orgs with no snapshots, and refuses an empty ledger', async () => {
    const flows = join(dir, 'project', 'flows');
    mkdirSync(flows, { recursive: true });
    writeFileSync(join(flows, 'Broken.flow-meta.xml'), '<NotAFlow/>');
    const ledger = join(dir, 'ledger');
    mkdirSync(join(ledger, '00DEMPTY'), { recursive: true });
    const result = await FlowcovDashboard.run([
      '--ledger-dir',
      ledger,
      '--project-dir',
      join(dir, 'project'),
      '--output-dir',
      join(dir, 'c'),
    ]);
    expect(result.orgs).toEqual([]);
    expect(readFileSync(result.file, 'utf8')).toContain('The ledger has no snapshots yet.');
    expect(ux.warn.getCalls().flatMap((c: { args: unknown[] }) => c.args)).toEqual([
      expect.stringMatching(/^Skipped flows\/Broken\.flow-meta\.xml: /),
    ]);

    const empty = join(dir, 'empty');
    mkdirSync(empty);
    await expect(FlowcovDashboard.run(['--ledger-dir', empty, '--output-dir', join(dir, 'd')])).rejects.toThrow(
      'has no org folders',
    );
    expect(existsSync(join(dir, 'd'))).toBe(false);
  });
});
