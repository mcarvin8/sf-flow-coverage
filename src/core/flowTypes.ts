/**
 * Flow process types that count toward the 75% coverage requirement for
 * "Deploy processes and flows as active": autolaunched Flows (including
 * record-triggered, platform event and scheduled), and Process Builder processes.
 */
export const COUNTED_PROCESS_TYPES = ['AutoLaunchedFlow', 'Workflow', 'CustomEvent', 'InvocableProcess'] as const;

export const DEFAULT_THRESHOLD = 75;

/** Process Builder process types, with what starts each. */
const PROCESS_BUILDER_TYPES: Record<string, string> = {
  workflow: 'record change',
  customevent: 'platform event',
  invocableprocess: 'invocable',
};

/** True for Process Builder processes, which Salesforce no longer supports. */
export function isProcessBuilder(processType: string | undefined): boolean {
  return !!processType && processType.toLowerCase() in PROCESS_BUILDER_TYPES;
}

/** A readable name for a process type: `Process Builder (record change)` for `Workflow`, else the type itself. */
export function processTypeLabel(processType: string): string {
  const trigger = PROCESS_BUILDER_TYPES[processType.toLowerCase()];
  return trigger ? `Process Builder (${trigger})` : processType;
}

/** What to do about Process Builder processes instead of writing tests for them. */
export const PROCESS_BUILDER_ADVICE =
  'Salesforce no longer supports Process Builder. Migrate processes to Flows with the Migrate to Flow tool in Setup rather than writing tests for them; each migrated Flow still needs an Apex test.';

/** The process type of screen Flows. */
export const SCREEN_FLOW_PROCESS_TYPE = 'Flow';

/** True for screen Flows, which don't count toward deploy-as-active coverage and which Apex tests can't run. */
export function isScreenFlow(processType: string | undefined): boolean {
  return processType?.toLowerCase() === SCREEN_FLOW_PROCESS_TYPE.toLowerCase();
}

/** Why screen Flows get no automated coverage, and what to do instead. */
export const SCREEN_FLOW_ADVICE =
  "Screen Flows don't count toward deploy-as-active coverage, and Apex tests can't run a Flow with screens, so no automated test covers them. Test them by hand, and move logic that doesn't need screens into autolaunched subflows, which Apex tests can cover.";

export function isCountedProcessType(processType: string | undefined): boolean {
  if (!processType) return false;
  const lower = processType.toLowerCase();
  return COUNTED_PROCESS_TYPES.some((t) => t.toLowerCase() === lower);
}

export function qualifiedFlowName(developerName: string, namespacePrefix?: string | null): string {
  return namespacePrefix ? `${namespacePrefix}__${developerName}` : developerName;
}

/** Splits `ns__Flow_Name` into namespace and developer name. Flow names cannot contain `__`, so the first one is the separator. */
export function splitFlowName(flowName: string): { namespacePrefix?: string; developerName: string } {
  const index = flowName.indexOf('__');
  if (index <= 0) return { developerName: flowName };
  return { namespacePrefix: flowName.slice(0, index), developerName: flowName.slice(index + 2) };
}

const FLOW_FILE = /([^/\\]+)\.flow(?:-meta\.xml)?$/;

/** Returns the Flow API name for a source-format (`.flow-meta.xml`) or metadata-format (`.flow`) file path, or undefined. */
export function flowNameFromPath(filePath: string): string | undefined {
  return FLOW_FILE.exec(filePath)?.[1];
}
