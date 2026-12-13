import { resolve } from 'node:path';
import { execCmd, TestSession } from '@salesforce/cli-plugins-testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DriftResult } from '../../../src/core/drift.js';

describe('flowcov drift NUTs', () => {
  let session: TestSession;
  // Six real snapshots of one scratch org, and the source first deployed to it; drift needs no org login.
  const ledger = resolve('test/fixtures/ledger');
  const project = resolve('test/fixtures/org-project');

  beforeAll(async () => {
    session = await TestSession.create({ devhubAuthStrategy: 'NONE' });
  });

  afterAll(async () => {
    await session?.clean();
  });

  it('fails on drift between the ledger and the source, without an org', () => {
    const result = execCmd<DriftResult>(
      `flowcov drift --ledger-dir ${ledger} --project-dir ${project} --fail-on-drift --json`,
      { ensureExitCode: 1 },
    ).jsonOutput?.result;
    expect(result?.flows.map((f) => [f.flowName, f.status])).toEqual([
      ['Flowcov_Account_Partial', 'differs'],
      ['Flowcov_Case_Untested', 'matches'],
      ['Flowcov_Contact_Full', 'differs'],
    ]);
  });
});
