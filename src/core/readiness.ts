import { missingCoverageWarning } from './coverageCheck.js';
import { describeElements, findUncoveredElements } from './elementCoverage.js';
import { describeApexClasses, describeSubflows, screenFlowCallees, untestedSubflows } from './flowCallees.js';
import { type DataQuery, type MetadataRead, readDeployAsActive, readIsSandbox } from './flowSettings.js';
import { DEFAULT_THRESHOLD, isProcessBuilder, SCREEN_FLOW_ADVICE } from './flowTypes.js';
import { salesforceCoveragePercent } from './ledger.js';
import type { CoverageSource, ReadinessFlow, ReadinessResult } from './types.js';

export type ReadinessOptions = {
  source: CoverageSource;
  /** Commit counts per Flow API name, used to rank uncovered Flows. */
  churn?: Map<string, number>;
  threshold?: number;
  /** Reads org settings, to report whether deploy-as-active is already on. */
  metadataRead?: MetadataRead;
  /** Queries org data, to tell production from sandboxes for the deploy-as-active advice. */
  dataQuery?: DataQuery;
};

/** Said under the covered Flows, since their element coverage reads like part of the requirement. */
export const ELEMENT_COVERAGE_NOTE =
  "Element coverage shows how much of each Flow the tests run. It doesn't count toward the threshold: a Flow counts once any test runs it.";

/** Said with the screen Flow list: how many there are and why they have no coverage. */
export function screenFlowNote(result: ReadinessResult): string {
  return `${result.screenFlows.length} active screen Flow(s) aren't part of the coverage above. ${SCREEN_FLOW_ADVICE}`;
}

/**
 * Rows of the screen Flow table, with a column only when some Flow has a value for it. `name`
 * formats the Flow name (inline code in Markdown).
 */
export function screenFlowRows(
  result: ReadinessResult,
  name = (flowName: string): string => flowName,
): Array<Record<string, string | number>> {
  const flows = result.screenFlows;
  const showChanges = flows.some((f) => f.changes !== undefined);
  const showSubflows = flows.some((f) => (f.callees?.subflows.length ?? 0) > 0);
  const showApex = flows.some((f) => (f.callees?.apexClasses.length ?? 0) > 0);
  const showLogic = flows.some((f) => (f.callees?.logic.length ?? 0) > 0);
  return flows.map((f) => ({
    Flow: name(f.flowName),
    Version: f.versionNumber ?? '',
    ...(showChanges ? { Changes: f.changes ?? '' } : {}),
    ...(showSubflows ? { Subflows: describeSubflows(f.callees?.subflows ?? []) } : {}),
    ...(showApex ? { 'Invocable Apex': describeApexClasses(f.callees?.apexClasses ?? []) } : {}),
    ...(showLogic ? { 'Logic in the Flow': describeElements(f.callees?.logic ?? []) } : {}),
  }));
}

/**
 * Said with the screen Flow list when subflows they call have no test, else undefined. Testing
 * those subflows covers the logic the screen Flows run.
 */
export function untestedSubflowNote(result: ReadinessResult): string | undefined {
  const names = [...new Set(result.screenFlows.flatMap((f) => untestedSubflows(f.callees)))].sort();
  if (names.length === 0) return undefined;
  return `${names.length} subflow(s) that screen Flows call have no Apex test: ${names.join(', ')}. Tests for them cover logic the screen Flows run.`;
}

/**
 * The report's coverage lines: the headline the requirement goes by, then any details. `strong`
 * marks the percentage (bold in Markdown).
 */
export function coverageLines(result: ReadinessResult, strong = (text: string): string => text): string[] {
  const threshold = `Threshold: ${result.threshold}%.`;
  const lines =
    result.coveredInactiveVersions === 0
      ? [
          `Flow coverage: ${strong(`${result.coveragePercent}%`)} (${result.coveredFlows} of ${result.totalFlows} active Flows and processes have a test). ${threshold}`,
        ]
      : [
          `Flow coverage: ${strong(`${result.salesforceCoveragePercent}%`)} as Salesforce calculates it (${result.coveredFlows + result.coveredInactiveVersions} of ${result.totalFlows + result.coveredInactiveVersions} Flows: ${result.coveredFlows} active and ${result.coveredInactiveVersions} inactive with a test, ${result.uncoveredFlows} active without one). ${threshold}`,
          `Active Flows with a test: ${result.coveragePercent}% (${result.coveredFlows} of ${result.totalFlows}). Salesforce also counts the latest inactive versions that have a test.`,
        ];
  if (result.thresholdAssumed) {
    lines.push(
      `${result.threshold}% is the usual requirement. Production's Process Automation Settings set the actual percentage: pass --threshold if it differs.`,
    );
  }
  return lines;
}

/**
 * Measures the org against the deploy-as-active coverage requirement the way Salesforce
 * calculates it: the Flow versions an Apex test covers (active ones, and latest inactive ones),
 * divided by the active versions without coverage plus the versions with coverage. A Flow counts
 * once any test runs it; how many of its elements run doesn't matter.
 */
export async function buildReadinessReport(options: ReadinessOptions): Promise<ReadinessResult> {
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const coveredInactiveVersions = (await options.source.countCoveredInactiveVersions?.()) ?? 0;
  const coverage = await options.source.listActiveCountedFlows();

  const flows: ReadinessFlow[] = [];
  for (const c of coverage) {
    // Sequential on purpose: one Tooling API query per partly covered Flow.
    const uncoveredElements = await findUncoveredElements(options.source, c);
    flows.push({
      flowName: c.flowName,
      processType: c.processType,
      versionNumber: c.versionNumber,
      covered: c.covered,
      elementCoveragePercent: c.elementCoveragePercent,
      tests: c.tests,
      changes: options.churn ? (options.churn.get(c.flowName) ?? 0) : undefined,
      ...(uncoveredElements ? { uncoveredElements } : {}),
    });
  }

  flows.sort(
    (a, b) =>
      Number(a.covered) - Number(b.covered) ||
      (b.changes ?? 0) - (a.changes ?? 0) ||
      a.flowName.localeCompare(b.flowName),
  );

  const totalFlows = flows.length;
  const coveredFlows = flows.filter((f) => f.covered).length;
  // With no active Flows to cover, Salesforce has nothing to block.
  const coveragePercent = totalFlows === 0 ? 100 : Math.round((coveredFlows / totalFlows) * 1000) / 10;
  // Covering an active Flow moves it from the uncovered part of the denominator to the covered
  // part, so the denominator stays the same.
  const covered = coveredFlows + coveredInactiveVersions;
  const counted = totalFlows + coveredInactiveVersions;
  // The one calculation every report shares, so they all match Salesforce.
  const salesforcePercent = salesforceCoveragePercent({
    countedFlows: totalFlows,
    coveredFlows,
    coveredInactiveVersions,
  });
  const flowsNeeded = Math.max(0, Math.ceil((threshold * counted) / 100) - covered);
  const warning = await missingCoverageWarning(options.source, totalFlows > 0 && coveredFlows === 0);
  const screenFlows = ((await options.source.listActiveScreenFlows?.()) ?? [])
    .map((f) => ({ ...f, changes: options.churn ? (options.churn.get(f.flowName) ?? 0) : undefined }))
    .sort((a, b) => (b.changes ?? 0) - (a.changes ?? 0) || a.flowName.localeCompare(b.flowName));
  const callees = await screenFlowCallees(
    options.source,
    screenFlows.map((f) => f.flowVersionId),
  );

  return {
    threshold,
    thresholdAssumed: options.threshold === undefined,
    totalFlows,
    coveredFlows,
    uncoveredFlows: totalFlows - coveredFlows,
    coveragePercent,
    salesforceCoveragePercent: salesforcePercent,
    coveredInactiveVersions,
    ready: flowsNeeded === 0,
    flowsNeeded,
    processBuilderProcesses: flows.filter((f) => isProcessBuilder(f.processType)).length,
    flows,
    screenFlows: screenFlows.map((f) => {
      const found = callees.get(f.flowVersionId);
      return found ? { ...f, callees: found } : f;
    }),
    deployAsActive: options.metadataRead ? await readDeployAsActive(options.metadataRead) : undefined,
    isSandbox: options.dataQuery ? await readIsSandbox(options.dataQuery) : undefined,
    warnings: warning ? [warning] : [],
  };
}
