import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execCmd, TestSession } from '@salesforce/cli-plugins-testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DashboardResult } from '../../../src/commands/flowcov/dashboard.js';

describe('flowcov dashboard NUTs', () => {
  let session: TestSession;
  // Six real snapshots of one scratch org, and the source first deployed to it; no org login needed.
  const ledger = resolve('test/fixtures/ledger');
  const project = resolve('test/fixtures/org-project');

  beforeAll(async () => {
    session = await TestSession.create({ devhubAuthStrategy: 'NONE' });
  });

  afterAll(async () => {
    await session?.clean();
  });

  it('writes a self-contained page from the ledger', () => {
    const out = join(session.dir, 'site');
    const result = execCmd<DashboardResult>(
      `flowcov dashboard --ledger-dir ${ledger} --project-dir ${project} --output-dir ${out} --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;
    expect(result?.orgs).toEqual([{ orgId: '00Dgw000004j566EAA', snapshots: 6, coveragePercent: 66.7, drifted: true }]);
    const page = readFileSync(join(out, 'index.html'), 'utf8');
    expect(page).toContain('<h1>Flow coverage</h1>');
    // Nothing loaded from elsewhere.
    expect(page).not.toMatch(/<(script|link)[^>]+(src|href)=/);
  });
});
