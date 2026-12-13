import { readFile } from 'node:fs/promises';

import type { Connection } from '@salesforce/core';

import { isCountedProcessType, qualifiedFlowName } from './flowTypes.js';
import { OrgCoverageSource } from './orgCoverageSource.js';
import { toolingQuery } from './toolingQuery.js';
import type { CoverageSource, FlowCoverage } from './types.js';

/** One Flow's coverage from the Apex tests a deployment ran (Metadata API `FlowCoverageResult`). */
export type DeployFlowCoverage = {
  /** Flow API name, prefixed with `namespace__` for managed Flows. */
  flowName: string;
  /** The Flow version's ID. */
  flowId: string;
  processType: string;
  elementsTotal: number;
  /** Lowercased names of the elements no test in the deployment ran. */
  uncoveredElementNames: string[];
};

/** The Flow coverage a deployment's Apex tests measured, read from its result. */
export type DeployResultCoverage = {
  /** Deployment ID, when the result has one. */
  id?: string;
  /** True for a validation (check-only deployment). */
  checkOnly?: boolean;
  /** Apex test methods the deployment ran. */
  testsRun: number;
  flows: DeployFlowCoverage[];
  /** Salesforce's Flow coverage warnings for the deployment (Metadata API `FlowCoverageWarning`). */
  warnings: string[];
};

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null;
/** The Metadata API returns a single item as an object and several as an array. */
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined ? [] : [value]);
const asNumber = (value: unknown): number => (typeof value === 'number' ? value : Number(value ?? 0) || 0);
const asString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

/**
 * Reads the Flow coverage from a deployment result: the `--json` output of `sf project deploy start`,
 * `validate`, `report`, `resume`, or `quick`, or a Metadata API `DeployResult`. Salesforce measures
 * the coverage of every active Flow from the Apex tests the deployment ran, but doesn't save it to
 * FlowTestCoverage, so this is the only place it can be read. Throws when the result has no test
 * results, such as a deployment with `NoTestRun`.
 */
export function parseDeployResult(json: unknown): DeployResultCoverage {
  // `sf ... --json` wraps the DeployResult in `result`.
  const result = isObject(json) && isObject(json.result) ? json.result : json;
  const details = isObject(result) && isObject(result.details) ? result.details : undefined;
  const runTestResult = details && isObject(details.runTestResult) ? details.runTestResult : undefined;
  if (!isObject(result) || !runTestResult) {
    throw new Error(
      'The deployment result has no Apex test results, so it has no Flow coverage. Deploy with tests, such as --test-level RunLocalTests, and save the result with --json.',
    );
  }

  const flows: DeployFlowCoverage[] = asArray(runTestResult.flowCoverage)
    .filter(isObject)
    .map((flow) => ({
      flowName: qualifiedFlowName(String(flow.flowName ?? ''), asString(flow.flowNamespace)),
      flowId: String(flow.flowId ?? ''),
      processType: String(flow.processType ?? ''),
      elementsTotal: asNumber(flow.numElements),
      uncoveredElementNames: asArray(flow.elementsNotCovered)
        .filter((name): name is string => typeof name === 'string')
        .map((name) => name.toLowerCase())
        .sort(),
    }))
    .filter((flow) => flow.flowName.length > 0)
    .sort((a, b) => a.flowName.localeCompare(b.flowName));

  const warnings = asArray(runTestResult.flowCoverageWarnings)
    .filter(isObject)
    .map((warning) => {
      const name = asString(warning.flowName);
      const flowName = name ? qualifiedFlowName(name, asString(warning.flowNamespace)) : undefined;
      const message = String(warning.message ?? '');
      return flowName ? `${flowName}: ${message}` : message;
    })
    .filter((message) => message.length > 0);

  return {
    id: asString(result.id),
    checkOnly: typeof result.checkOnly === 'boolean' ? result.checkOnly : undefined,
    testsRun: asNumber(runTestResult.numTestsRun ?? result.numberTestsCompleted),
    flows,
    warnings,
  };
}

/**
 * A text file's content, whatever PowerShell saved it as: `>` writes UTF-16 in Windows PowerShell
 * and UTF-8 with a byte order mark in PowerShell 7's `Out-File`.
 */
function decodeText(bytes: Buffer): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString('utf16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return Buffer.from(bytes.subarray(2)).swap16().toString('utf16le');
  const text = bytes.toString('utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Reads and parses a deployment result file. */
export async function readDeployResult(path: string): Promise<DeployResultCoverage> {
  let json: unknown;
  try {
    json = JSON.parse(decodeText(await readFile(path)));
  } catch (error) {
    throw new Error(`Couldn't read the deployment result ${path}: ${(error as Error).message}`, {
      cause: error,
    });
  }
  return parseDeployResult(json);
}

/** A deployment's Flow coverage as the plugin reports coverage. */
function toFlowCoverage(flow: DeployFlowCoverage): FlowCoverage {
  const uncovered = flow.uncoveredElementNames.length;
  const elementsCovered = Math.max(0, flow.elementsTotal - uncovered);
  return {
    flowName: flow.flowName,
    flowVersionId: flow.flowId,
    processType: flow.processType,
    status: 'Active',
    // The result doesn't say which tests ran a Flow, only which elements no test ran.
    covered: elementsCovered > 0,
    elementsCovered,
    elementsTotal: flow.elementsTotal,
    elementCoveragePercent: flow.elementsTotal > 0 ? Math.round((elementsCovered / flow.elementsTotal) * 1000) / 10 : 0,
    tests: [],
    uncoveredElementNames: flow.uncoveredElementNames,
  };
}

/**
 * Coverage from a deployment's Apex tests instead of FlowTestCoverage. Salesforce reports every
 * active Flow in the result, with the elements no test ran; it doesn't say which tests ran each
 * Flow, or the version number. Reading Flow content, for content checks and diagrams, needs an org:
 * pass `org` to read it from there.
 */
export class DeployResultCoverageSource implements CoverageSource {
  private readonly flows: FlowCoverage[];

  public constructor(
    deployment: DeployResultCoverage,
    private readonly org?: CoverageSource,
  ) {
    this.flows = deployment.flows.map(toFlowCoverage);
  }

  public async listActiveCountedFlows(): Promise<FlowCoverage[]> {
    return this.flows.filter((flow) => isCountedProcessType(flow.processType));
  }

  public async getFlowCoverage(flowNames: string[]): Promise<FlowCoverage[]> {
    const names = new Set(flowNames);
    return this.flows.filter((flow) => names.has(flow.flowName));
  }

  public getFlowFingerprint: CoverageSource['getFlowFingerprint'] = async (flowVersionId) =>
    this.org?.getFlowFingerprint?.(flowVersionId);

  public getFlowDiagramGraph: CoverageSource['getFlowDiagramGraph'] = async (flowVersionId) =>
    this.org?.getFlowDiagramGraph?.(flowVersionId);

  public getFlowCallees: CoverageSource['getFlowCallees'] = async (flowVersionId) =>
    this.org?.getFlowCallees?.(flowVersionId);

  public getApexClassCoverage: CoverageSource['getApexClassCoverage'] = async (classNames) =>
    this.org?.getApexClassCoverage ? this.org.getApexClassCoverage(classNames) : new Map();
}

/**
 * The coverage source a command reads: a deployment result when one is given (with the org, if
 * any, for Flow content), else the org. Throws `noSource` when there is neither.
 */
export async function coverageSource(
  connection: Connection | undefined,
  deployResultPath: string | undefined,
  noSource: string,
): Promise<{ source: CoverageSource; warnings: string[] }> {
  const org = connection ? new OrgCoverageSource(toolingQuery(connection)) : undefined;
  if (deployResultPath) {
    const deployment = await readDeployResult(deployResultPath);
    return { source: new DeployResultCoverageSource(deployment, org), warnings: deployment.warnings };
  }
  if (!org) throw new Error(noSource);
  return { source: org, warnings: [] };
}
