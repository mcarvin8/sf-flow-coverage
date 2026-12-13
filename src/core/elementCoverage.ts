import { executableElements } from './flowFingerprint.js';
import type { CoverageSource, FlowCoverage, UncoveredElement } from './types.js';

/**
 * The elements of a covered Flow version that no Apex test ran, read from the version's content
 * in the org. Undefined for Flows no test runs (every element is uncovered), and when the
 * source can't read element coverage or the version's content.
 */
export async function findUncoveredElements(
  source: CoverageSource,
  flow: FlowCoverage,
): Promise<UncoveredElement[] | undefined> {
  if (!flow.covered) return undefined;
  if (flow.elementsTotal > 0 && flow.elementsCovered >= flow.elementsTotal) return [];
  if ((!flow.coveredElementNames && !flow.uncoveredElementNames) || !source.getFlowFingerprint) return undefined;
  const fingerprint = await source.getFlowFingerprint(flow.flowVersionId);
  if (!fingerprint) return undefined;
  const elements = executableElements(fingerprint);
  const covered = coveredElementSet(
    flow,
    elements.map((element) => element.name),
  );
  return covered && elements.filter((element) => !covered.has(element.name.toLowerCase()));
}

/**
 * Lowercased names of the elements some test ran, out of `elementNames` (all of the Flow's
 * elements): from the covered names the org reports, or else from the uncovered names a deployment
 * result reports. Undefined when the source reports neither.
 */
export function coveredElementSet(flow: FlowCoverage, elementNames: readonly string[]): Set<string> | undefined {
  // FlowElementTestCoverage and deployment results report element names in lower case.
  if (flow.coveredElementNames) return new Set(flow.coveredElementNames.map((name) => name.toLowerCase()));
  if (!flow.uncoveredElementNames) return undefined;
  const uncovered = new Set(flow.uncoveredElementNames.map((name) => name.toLowerCase()));
  return new Set(elementNames.map((name) => name.toLowerCase()).filter((name) => !uncovered.has(name)));
}

const MAX_LISTED = 5;

/** `Name (type)` for each element, shortened after the first few. */
export function describeElements(elements: UncoveredElement[], max = MAX_LISTED): string {
  const shown = elements.slice(0, max).map((e) => `${e.name} (${e.type})`);
  return elements.length > max ? `${shown.join(', ')} and ${elements.length - max} more` : shown.join(', ');
}
