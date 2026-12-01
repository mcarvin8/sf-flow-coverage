import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { execCmd, TestSession } from '@salesforce/cli-plugins-testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { GateResult, ReadinessResult, TransformResult } from '../../src/core/types.js';

/**
 * Runs readiness, gate, and transform against a scratch org with known Flow coverage. Needs a Dev
 * Hub's auth URL in TESTKIT_AUTH_URL. Locally, set it from
 * `sf org auth show-sfdx-auth-url --target-org <dev hub> --json` (`result.sfdxAuthUrl`): testkit's
 * TESTKIT_HUB_USERNAME shortcut reads `sf org display --verbose`, which newer CLIs redact.
 * Run with `npm run test:nuts:org`; `npm run test:nuts` leaves these out.
 *
 * The fixture project's Apex test creates a Banking account and a contact, so:
 * - Flowcov_Account_Partial runs, but not its Set_Other_Description element;
 * - Flowcov_Contact_Full runs in full;
 * - Flowcov_Case_Untested never runs.
 */
const PARTIAL = 'Flowcov_Account_Partial';
const FULL = 'Flowcov_Contact_Full';
const UNTESTED = 'Flowcov_Case_Untested';
const FLOWS = [PARTIAL, FULL, UNTESTED];

describe('flowcov commands against a scratch org', () => {
  let session: TestSession;
  let username: string;

  beforeAll(async () => {
    session = await TestSession.create({
      project: { sourceDir: join('test', 'fixtures', 'org-project') },
      devhubAuthStrategy: 'AUTO',
      // One day, so an org a cancelled run leaves behind expires instead of holding a scratch org slot.
      scratchOrgs: [{ config: 'config/project-scratch-def.json', setDefault: true, duration: 1 }],
    });
    username = [...session.orgs.values()][0]?.username as string;
    execCmd('project deploy start --source-dir force-app --wait 30 --json', { ensureExitCode: 0, cli: 'sf' });
    // --code-coverage is what makes Salesforce record Flow coverage.
    execCmd('apex run test --class-names FlowcovFixtureTest --code-coverage --wait 30 --json', {
      ensureExitCode: 0,
      cli: 'sf',
    });
  });

  afterAll(async () => {
    await session?.clean();
  });

  it('readiness reports which Flows a test runs, and the elements it misses', () => {
    const result = execCmd<ReadinessResult>(
      `flowcov readiness --target-org ${username} --project-dir ${session.project.dir} --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;

    const flows = new Map(result?.flows.map((f) => [f.flowName, f]));
    expect(FLOWS.every((name) => flows.has(name))).toBe(true);
    expect(flows.get(PARTIAL)).toMatchObject({ covered: true, uncoveredElements: [{ name: 'Set_Other_Description' }] });
    expect(flows.get(FULL)).toMatchObject({ covered: true, elementCoveragePercent: 100 });
    expect(flows.get(UNTESTED)).toMatchObject({ covered: false });
    expect(result?.coveredFlows).toBe(result?.flows.filter((f) => f.covered).length);
    expect(result?.isSandbox).toBe(true);
  });

  it('gate fails the untested Flow and passes the others', () => {
    const flags = FLOWS.map((name) => `--flow ${name}`).join(' ');
    const result = execCmd<GateResult>(`flowcov gate --target-org ${username} ${flags} --json`, {
      ensureExitCode: 1,
    }).jsonOutput?.result;

    expect(result?.passed).toBe(false);
    expect(Object.fromEntries(result?.flows.map((f) => [f.flowName, f.status]) ?? [])).toEqual({
      [PARTIAL]: 'pass',
      [FULL]: 'pass',
      [UNTESTED]: 'fail',
    });
    const partial = result?.flows.find((f) => f.flowName === PARTIAL);
    expect(partial?.diagram).toContain('✅ Decision<br/>Is Banking');
    expect(partial?.diagram).toContain('❌ Assignment<br/>Set Other Description');
    expect(partial?.diagram).toContain('Start<br/>Account created, before save');
    expect(result?.flows.find((f) => f.flowName === FULL)?.diagram).toBeUndefined();
  });

  it('gate draws the coverage diagram in its Markdown report', () => {
    const output = execCmd(`flowcov gate --target-org ${username} --flow ${PARTIAL} --output-format markdown`, {
      ensureExitCode: 0,
    }).shellOutput.stdout;
    expect(output).toContain('**Passed** for 1 Flow(s).');
    expect(output).toContain('```mermaid');
    expect(output).toContain(`<summary><code>${PARTIAL}</code>`);
  });

  it('transform writes element coverage for each Flow file', () => {
    const outputDir = join(session.project.dir, 'coverage');
    const result = execCmd<TransformResult>(
      `flowcov transform --target-org ${username} --project-dir ${session.project.dir} --output-dir ${outputDir} --format lcov --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;

    const flows = new Map(result?.flows.map((f) => [f.flowName, f]));
    expect(flows.get(PARTIAL)).toMatchObject({ elementsCovered: 2, elementsTotal: 3 });
    expect(flows.get(FULL)).toMatchObject({ elementsCovered: 1, elementsTotal: 1 });
    const lcov = join(outputDir, 'flow-coverage.info');
    expect(existsSync(lcov)).toBe(true);
    expect(readFileSync(lcov, 'utf8')).toContain(`${PARTIAL}.flow-meta.xml`);
  });
});
