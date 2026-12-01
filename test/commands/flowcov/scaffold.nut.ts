import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execCmd, TestSession } from '@salesforce/cli-plugins-testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ScaffoldResult } from '../../../src/core/types.js';

describe('flowcov scaffold NUTs', () => {
  let session: TestSession;
  let out: string;
  const project = resolve('test/fixtures/project');

  beforeAll(async () => {
    session = await TestSession.create({ devhubAuthStrategy: 'NONE' });
    out = mkdtempSync(join(tmpdir(), 'sf-flow-coverage-nut-'));
  });

  afterAll(async () => {
    await session?.clean();
    rmSync(out, { recursive: true, force: true });
  });

  it('generates an Apex test class for a record-triggered Flow', () => {
    const result = execCmd<ScaffoldResult>(
      `flowcov scaffold --flow Account_After_Save --project-dir ${project} --output-dir ${out} --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;

    expect(result?.created.map((c) => c.className)).toEqual(['Account_After_Save_FlowTest']);
    const classPath = join(out, 'Account_After_Save_FlowTest.cls');
    expect(readFileSync(classPath, 'utf8')).toContain('private class Account_After_Save_FlowTest');
    expect(existsSync(`${classPath}-meta.xml`)).toBe(true);
  });

  it('writes a manual test plan for a screen Flow instead of an Apex test', () => {
    const plans = join(out, 'plans');
    const result = execCmd<ScaffoldResult>(
      `flowcov scaffold --flow Intake_Screen --project-dir ${project} --output-dir ${out} --test-plan-dir ${plans} --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;
    expect(result?.created).toEqual([]);
    expect(result?.testPlans.map((p) => p.flowName)).toEqual(['Intake_Screen']);
    expect(readFileSync(join(plans, 'Intake_Screen.md'), 'utf8')).toContain('# Test plan: Intake Screen');
    expect(existsSync(join(project, 'flow-test-plans'))).toBe(false);
  });

  it('writes a test plan for every active screen Flow with --screen-flows', () => {
    const plans = join(out, 'all-plans');
    const result = execCmd<ScaffoldResult>(
      `flowcov scaffold --screen-flows --project-dir ${project} --output-dir ${out} --test-plan-dir ${plans} --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;
    expect(result?.testPlans.map((p) => p.flowName)).toEqual(['Intake_Screen']);
    expect(result?.created).toEqual([]);
    expect(existsSync(join(plans, 'Intake_Screen.md'))).toBe(true);
  });

  it('skips Flows it has no metadata file for', () => {
    const result = execCmd<ScaffoldResult>(
      `flowcov scaffold --flow Missing_Flow --project-dir ${project} --output-dir ${out} --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;
    expect(result?.created).toEqual([]);
    expect(result?.skipped.map((s) => s.flowName)).toEqual(['Missing_Flow']);
  });

  it('fails without --flow or --uncovered', () => {
    execCmd(`flowcov scaffold --project-dir ${project}`, { ensureExitCode: 1 });
  });
});
