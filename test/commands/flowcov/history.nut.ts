import { resolve } from 'node:path';
import { execCmd, TestSession } from '@salesforce/cli-plugins-testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { HistoryResult } from '../../../src/commands/flowcov/history.js';

describe('flowcov history NUTs', () => {
  let session: TestSession;
  // Six real snapshots of one scratch org; history needs no org login to read them.
  const ledger = resolve('test/fixtures/ledger');

  beforeAll(async () => {
    session = await TestSession.create({ devhubAuthStrategy: 'NONE' });
  });

  afterAll(async () => {
    await session?.clean();
  });

  it('reads a committed ledger without an org', () => {
    const result = execCmd<HistoryResult>(`flowcov history --ledger-dir ${ledger} --json`, { ensureExitCode: 0 })
      .jsonOutput?.result;
    expect(result?.orgId).toBe('00Dgw000004j566EAA');
    expect(result?.diffs.map((d) => d.events.length)).toEqual([3, 2, 1, 2, 3]);
  });

  it('exits with code 1 when the latest change matches --fail-on', () => {
    const result = execCmd<HistoryResult>(`flowcov history --ledger-dir ${ledger} --fail-on coverage-lost --json`, {
      ensureExitCode: 1,
    }).jsonOutput?.result;
    expect(result?.alerts.map((a) => a.alert)).toEqual(['coverage-lost']);
  });

  it('prints the history as Markdown', () => {
    const output = execCmd(`flowcov history --ledger-dir ${ledger} --output-format markdown`, { ensureExitCode: 0 })
      .shellOutput.stdout;
    expect(output).toContain('## Flow coverage history');
    expect(output).toContain('`Flowcov_Contact_Full` lost its coverage');
  });
});
