import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execCmd, TestSession } from '@salesforce/cli-plugins-testkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fingerprintHashFromXml, type LedgerSnapshot } from '../../src/core/ledger.js';
import type { GateResult, ReadinessResult, TransformResult } from '../../src/core/types.js';

/**
 * Runs readiness, gate, transform, and snapshot against a scratch org with known Flow coverage. Needs a Dev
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
/**
 * Scratch orgs name their admin user "User User", and the scratch org definition can't change it, so
 * the setup renames the admin to a name the snapshot test can look for.
 */
const ADMIN = { first: 'Flowcov', last: 'CI' };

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
    execCmd(
      `data update record --sobject User --where "Username='${username}'" --values "FirstName=${ADMIN.first} LastName=${ADMIN.last}" --json`,
      { ensureExitCode: 0, cli: 'sf' },
    );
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

  it('gate draws a coverage diagram for each Flow in its Markdown report', () => {
    const flags = FLOWS.map((name) => `--flow ${name}`).join(' ');
    const output = execCmd(`flowcov gate --target-org ${username} ${flags} --output-format markdown --diagram all`, {
      ensureExitCode: 1,
    }).shellOutput.stdout;
    expect(output).toContain('**Failed** for 1 of 3 Flow(s).');
    expect(output.match(/```mermaid/g)).toHaveLength(FLOWS.length);
    for (const name of FLOWS) expect(output).toContain(`<summary><code>${name}</code>`);

    // In CI, add the report to the job summary, so a change to how diagrams are drawn can be
    // checked by eye as GitHub renders them, from a real org.
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${output}\n`);
  });

  it('snapshot records who saved and activated each Flow, and content hashes that match the source files', () => {
    const ledgerDir = join(session.project.dir, 'flow-ledger');
    const result = execCmd<LedgerSnapshot & { file: string }>(
      `flowcov snapshot --target-org ${username} --ledger-dir ${ledgerDir} --project-dir ${session.project.dir} --trigger ci --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;

    expect(result?.summary).toMatchObject({ countedFlows: 3, coveredFlows: 2, coveragePercent: 66.7, screenFlows: 0 });
    expect(readdirSync(join(ledgerDir, result?.org.orgId as string))).toHaveLength(1);
    const flowsDir = join(session.project.dir, 'force-app', 'main', 'default', 'flows');
    for (const flow of result?.flows ?? []) {
      // The name is read when the snapshot is taken, so it shows the renamed admin who deployed them.
      expect([flow.flowName, flow.lastModifiedBy]).toEqual([flow.flowName, `${ADMIN.first} ${ADMIN.last}`]);
      // The setup deployed each Flow as active, which the Setup Audit Trail records with the admin's name.
      expect([flow.flowName, flow.activatedBy]).toEqual([flow.flowName, `${ADMIN.first} ${ADMIN.last}`]);
      expect([flow.flowName, typeof flow.activatedAt]).toEqual([flow.flowName, 'string']);
      const source = readFileSync(join(flowsDir, `${flow.flowName}.flow-meta.xml`), 'utf8');
      expect([flow.flowName, flow.fingerprintHash]).toEqual([flow.flowName, fingerprintHashFromXml(source)]);
    }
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

  // Last, because it changes the org: it saves a new version of the fully covered Flow.
  it("a deploy that runs Apex tests doesn't record Flow coverage", () => {
    // The ledger CI example runs `sf apex run test --code-coverage` before a snapshot after a deploy because of
    // this. If Salesforce starts recording coverage in deploys, this fails, and that step can go.
    const file = join(session.project.dir, 'force-app', 'main', 'default', 'flows', `${FULL}.flow-meta.xml`);
    const source = readFileSync(file, 'utf8');
    const changed = source.replace(
      '<description>Covered in full by the Apex test.</description>',
      '<description>Covered in full by the Apex test, then saved again.</description>',
    );
    expect(changed).not.toBe(source);
    writeFileSync(file, changed);
    execCmd(
      `project deploy start --source-dir ${file} --test-level RunSpecifiedTests --tests FlowcovFixtureTest --wait 30 --json`,
      { ensureExitCode: 0, cli: 'sf' },
    );

    const result = execCmd<ReadinessResult>(
      `flowcov readiness --target-org ${username} --project-dir ${session.project.dir} --json`,
      { ensureExitCode: 0 },
    ).jsonOutput?.result;
    // The deploy ran FlowcovFixtureTest, which runs the Flow in full, yet its new version has no coverage.
    expect(result?.flows.find((f) => f.flowName === FULL)).toMatchObject({ covered: false });
  });
});
