import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  coverageSource,
  DeployResultCoverageSource,
  parseDeployResult,
  readDeployResult,
} from '../../src/core/deployResult.js';
import { fingerprintFromXml } from '../../src/core/flowFingerprint.js';
import { evaluateGate } from '../../src/core/gate.js';
import { buildFlowFileCoverage } from '../../src/core/transform.js';
import type { CoverageSource } from '../../src/core/types.js';

const FIXTURE = resolve('test/fixtures/deploy-results/deploy-start.json');
const PROJECT = resolve('test/fixtures/org-project');

const flowCoverage = (overrides: Record<string, unknown> = {}) => ({
  flowId: '301000000000009',
  flowName: 'Thing',
  flowNamespace: null,
  numElements: 2,
  numElementsNotCovered: 1,
  elementsNotCovered: ['b'],
  processType: 'AutoLaunchedFlow',
  ...overrides,
});
const deployResult = (runTestResult: Record<string, unknown>) => ({ details: { runTestResult } });

describe('parseDeployResult', () => {
  it('reads the Flow coverage from `sf project deploy start --json` output', async () => {
    const deployment = await readDeployResult(FIXTURE);
    expect(deployment).toMatchObject({ id: '0Af000000000001AAA', checkOnly: false, testsRun: 1, warnings: [] });
    expect(deployment.flows).toEqual([
      {
        flowName: 'Flowcov_Account_Partial',
        flowId: '301000000000001',
        processType: 'AutoLaunchedFlow',
        elementsTotal: 3,
        uncoveredElementNames: ['set_other_description'],
      },
      {
        flowName: 'Flowcov_Case_Untested',
        flowId: '301000000000002',
        processType: 'AutoLaunchedFlow',
        elementsTotal: 1,
        uncoveredElementNames: ['set_case_description'],
      },
      {
        flowName: 'Flowcov_Contact_Full',
        flowId: '301000000000003',
        processType: 'AutoLaunchedFlow',
        elementsTotal: 1,
        uncoveredElementNames: [],
      },
    ]);
  });

  it('reads a Metadata API DeployResult, with single items as objects and numbers as strings', () => {
    const deployment = parseDeployResult(
      deployResult({
        numTestsRun: '3',
        flowCoverage: flowCoverage({ flowNamespace: 'acme', numElements: '4', elementsNotCovered: 'Second' }),
        flowCoverageWarnings: [
          { flowName: 'Thing', flowNamespace: 'acme', message: 'Not covered.' },
          { message: 'Org-wide Flow coverage is 50%.' },
          { message: '' },
        ],
      }),
    );
    expect(deployment).toEqual({
      id: undefined,
      checkOnly: undefined,
      testsRun: 3,
      flows: [
        {
          flowName: 'acme__Thing',
          flowId: '301000000000009',
          processType: 'AutoLaunchedFlow',
          elementsTotal: 4,
          uncoveredElementNames: ['second'],
        },
      ],
      warnings: ['acme__Thing: Not covered.', 'Org-wide Flow coverage is 50%.'],
    });
    expect(parseDeployResult(deployResult({})).flows).toEqual([]);
  });

  it('refuses a result with no Apex test results', () => {
    for (const json of [{ result: { status: 'Succeeded', details: {} } }, null, 'text']) {
      expect(() => parseDeployResult(json)).toThrow('has no Apex test results');
    }
  });

  describe('readDeployResult', () => {
    let dir: string;
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), 'sf-flow-coverage-deploy-'));
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    it('says which file it could not read', async () => {
      const broken = join(dir, 'broken.json');
      writeFileSync(broken, '{ not json');
      await expect(readDeployResult(broken)).rejects.toThrow(`Couldn't read the deployment result ${broken}`);
    });

    it('reads files PowerShell saved as UTF-16 or with a byte order mark', async () => {
      const text = readFileSync(FIXTURE, 'utf8');
      const utf16le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
      const utf16be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(text, 'utf16le').swap16()]);
      const utf8Bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')]);
      for (const [name, bytes] of Object.entries({ utf16le, utf16be, utf8Bom })) {
        const file = join(dir, `${name}.json`);
        writeFileSync(file, bytes);
        expect((await readDeployResult(file)).flows).toHaveLength(3);
      }
    });
  });
});

describe('DeployResultCoverageSource', () => {
  it('counts a Flow as covered when a test ran any of its elements, and only lists counted Flows', async () => {
    const source = new DeployResultCoverageSource(
      parseDeployResult(
        deployResult({
          flowCoverage: [
            flowCoverage({ flowName: 'Ran' }),
            flowCoverage({ flowName: 'Not_Run', numElementsNotCovered: 2, elementsNotCovered: ['a', 'b'] }),
            flowCoverage({ flowName: 'Screen', processType: 'Flow' }),
          ],
        }),
      ),
    );
    const flows = await source.listActiveCountedFlows();
    expect(flows.map((f) => [f.flowName, f.covered, f.elementsCovered, f.elementCoveragePercent])).toEqual([
      ['Not_Run', false, 0, 0],
      ['Ran', true, 1, 50],
    ]);
    expect(flows[0]).toMatchObject({ status: 'Active', tests: [], uncoveredElementNames: ['a', 'b'] });
    expect((await source.getFlowCoverage(['Screen', 'Missing'])).map((f) => f.flowName)).toEqual(['Screen']);
    // Without an org, there is no Flow content to read.
    expect(await source.getFlowFingerprint?.('301000000000009')).toBeUndefined();
    expect(await source.getFlowDiagramGraph?.('301000000000009')).toBeUndefined();
    expect(await source.getFlowCallees?.('301000000000009')).toBeUndefined();
    expect(await source.getApexClassCoverage?.(['A'])).toEqual(new Map());
  });

  it('reads Flow content from the org when given one', async () => {
    const org: CoverageSource = {
      listActiveCountedFlows: async () => [],
      getFlowCoverage: async () => [],
      getFlowCallees: async () => ({ subflows: ['Sub'], apexActions: [] }) as never,
      getApexClassCoverage: async () => new Map([['A', 90]]),
    };
    const source = new DeployResultCoverageSource(await readDeployResult(FIXTURE), org);
    expect(await source.getFlowCallees?.('301')).toEqual({ subflows: ['Sub'], apexActions: [] });
    expect(await source.getApexClassCoverage?.(['A'])).toEqual(new Map([['A', 90]]));
    expect(await source.getFlowFingerprint?.('301')).toBeUndefined();
  });
});

describe('coverageSource', () => {
  it('reads a deployment result when given one, and needs an org or a result', async () => {
    const { source, warnings } = await coverageSource(undefined, FIXTURE, 'no source');
    expect(source).toBeInstanceOf(DeployResultCoverageSource);
    expect(warnings).toEqual([]);
    await expect(coverageSource(undefined, undefined, 'no source')).rejects.toThrow('no source');
  });
});

describe('a deployment result in gate and transform', () => {
  it('gates changed Flows on the tests the deployment ran', async () => {
    const source = new DeployResultCoverageSource(await readDeployResult(FIXTURE));
    const result = await evaluateGate({
      source,
      candidates: ['Flowcov_Account_Partial', 'Flowcov_Case_Untested', 'Flowcov_Contact_Full', 'Not_Deployed'].map(
        (flowName) => ({ flowName }),
      ),
      minElementCoverage: 50,
      diagram: 'all',
    });
    expect(result.flows.map((f) => [f.flowName, f.status, f.reason])).toEqual([
      ['Flowcov_Account_Partial', 'pass', 'Run by Apex tests.'],
      ['Flowcov_Case_Untested', 'fail', 'No Apex test runs this Flow.'],
      ['Flowcov_Contact_Full', 'pass', 'Run by Apex tests.'],
      [
        'Not_Deployed',
        'fail',
        'Flow not found in the target org. Deploy the branch and run Apex tests before running the gate.',
      ],
    ]);
    // No org to read the Flow's content from: no element list or diagram.
    expect(result.flows[0]).not.toHaveProperty('uncoveredElements');
    expect(result.flows[0]).not.toHaveProperty('diagram');
  });

  it('names the uncovered elements and draws diagrams with an org for the Flow content', async () => {
    const xml = readFileSync(
      join(PROJECT, 'force-app/main/default/flows/Flowcov_Account_Partial.flow-meta.xml'),
      'utf8',
    );
    const org: CoverageSource = {
      listActiveCountedFlows: async () => [],
      getFlowCoverage: async () => [],
      getFlowFingerprint: async () => fingerprintFromXml(xml),
      getFlowDiagramGraph: async () => ({
        nodes: [
          { name: 'Is_Banking', type: 'Decision', label: 'Is Banking' },
          { name: 'Set_Other_Description', type: 'Assignment', label: 'Set Other Description' },
        ],
        edges: [],
      }),
    };
    const source = new DeployResultCoverageSource(await readDeployResult(FIXTURE), org);
    const result = await evaluateGate({
      source,
      candidates: [{ flowName: 'Flowcov_Account_Partial' }],
      minElementCoverage: 70,
      diagram: 'all',
    });
    const [flow] = result.flows;
    expect(flow).toMatchObject({ status: 'fail', elementCoveragePercent: 66.7 });
    expect(flow.uncoveredElements?.map((e) => e.name)).toEqual(['Set_Other_Description']);
    expect(flow.reason).toContain('Not run by any test: Set_Other_Description');
    expect(flow.diagram).toContain('✅ Decision<br/>Is Banking');
    expect(flow.diagram).toContain('❌ Assignment<br/>Set Other Description');
  });

  it('maps the deployment coverage onto Flow files, uncovered Flows included', async () => {
    const report = await buildFlowFileCoverage({
      source: new DeployResultCoverageSource(await readDeployResult(FIXTURE)),
      projectDir: PROJECT,
    });
    expect(report.warnings).toEqual([]);
    expect(report.skipped).toEqual([]);
    expect(
      Object.fromEntries(
        report.files.map((f) => [f.flowName, f.lines.map((l) => `${l.element}:${l.covered ? 'run' : 'not run'}`)]),
      ),
    ).toEqual({
      Flowcov_Account_Partial: ['Set_Banking_Description:run', 'Set_Other_Description:not run', 'Is_Banking:run'],
      Flowcov_Case_Untested: ['Set_Case_Description:not run'],
      Flowcov_Contact_Full: [expect.stringMatching(/:run$/)],
    });
  });

  it('warns when a deployment reports elements a Flow file does not have', async () => {
    const source = new DeployResultCoverageSource(
      parseDeployResult(
        deployResult({
          flowCoverage: flowCoverage({
            flowName: 'Flowcov_Contact_Full',
            numElements: 1,
            elementsNotCovered: ['renamed_element'],
          }),
        }),
      ),
    );
    const report = await buildFlowFileCoverage({ source, projectDir: PROJECT });
    expect(report.warnings).toEqual([
      expect.stringMatching(
        /^Flowcov_Contact_Full: the version in the org has elements that .* doesn't \(renamed_element\)/,
      ),
    ]);
  });
});
