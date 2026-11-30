import { isScreenFlow } from './flowTypes.js';
import type {
  CoverageSource,
  FlowCallees,
  ScreenFlowApexClass,
  ScreenFlowCallees,
  ScreenFlowSubflow,
  UncoveredElement,
} from './types.js';

type Rec = Record<string, unknown>;

const asRecord = (value: unknown): Rec | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : undefined;

/** A metadata list, which may come back as a single object when it holds one entry. */
const asRecords = (value: unknown): Rec[] =>
  (Array.isArray(value) ? value : [value]).map(asRecord).filter((v): v is Rec => !!v);

const name = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

/** Elements that hold logic a test could run if it lived in an autolaunched Flow. */
const LOGIC_TYPES = ['recordLookups', 'recordCreates', 'recordUpdates', 'recordDeletes', 'decisions', 'assignments'];

const unique = (values: Array<string | undefined>): string[] =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));

/**
 * The subflows and invocable Apex a Flow calls directly, and its own logic elements. Reads the
 * Tooling API's `Flow.Metadata` JSON (or parsed source XML, which has the same shape).
 */
export function calleesFromMetadata(metadata: unknown): FlowCallees {
  const flow = asRecord(metadata) ?? {};
  const subflows = unique(asRecords(flow.subflows).map((s) => name(s.flowName)));
  const apexClasses = unique([
    ...asRecords(flow.actionCalls)
      .filter((a) => a.actionType === 'apex')
      .map((a) => name(a.actionName)),
    ...asRecords(flow.apexPluginCalls).map((a) => name(a.apexClass)),
  ]);
  const logic: UncoveredElement[] = LOGIC_TYPES.flatMap((type) =>
    asRecords(flow[type]).flatMap((element) => {
      const elementName = name(element.name);
      return elementName ? [{ name: elementName, type: type.replace(/s$/, '') }] : [];
    }),
  );
  return { subflows, apexClasses, logic };
}

/**
 * What each screen Flow version calls, with the coverage of each callee: whether a test runs each
 * subflow, and each invocable Apex class's line coverage. Versions whose content the source can't
 * read are left out. Reads one version's content per query, then the callees' coverage in bulk.
 */
export async function screenFlowCallees(
  source: CoverageSource,
  flowVersionIds: string[],
): Promise<Map<string, ScreenFlowCallees>> {
  const result = new Map<string, ScreenFlowCallees>();
  if (!source.getFlowCallees || flowVersionIds.length === 0) return result;
  const read = new Map<string, FlowCallees>();
  for (const id of flowVersionIds) {
    // Sequential on purpose: the Tooling API returns Flow.Metadata one version per query.
    const callees = await source.getFlowCallees(id);
    if (callees) read.set(id, callees);
  }

  const subflowNames = unique([...read.values()].flatMap((c) => c.subflows));
  const classNames = unique([...read.values()].flatMap((c) => c.apexClasses));
  const subflowCoverage = new Map((await source.getFlowCoverage(subflowNames)).map((f) => [f.flowName, f]));
  const apexCoverage =
    classNames.length > 0 && source.getApexClassCoverage
      ? await source.getApexClassCoverage(classNames)
      : new Map<string, number>();

  for (const [id, callees] of read) {
    const subflows: ScreenFlowSubflow[] = callees.subflows.map((flowName) => {
      const flow = subflowCoverage.get(flowName);
      if (!flow) return { flowName, status: 'notFound' };
      if (isScreenFlow(flow.processType)) return { flowName, status: 'screenFlow' };
      return { flowName, status: flow.covered ? 'covered' : 'uncovered' };
    });
    const apexClasses: ScreenFlowApexClass[] = callees.apexClasses.map((className) => ({
      className,
      coveragePercent: apexCoverage.get(className),
    }));
    result.set(id, { subflows, apexClasses, logic: callees.logic });
  }
  return result;
}

const SUBFLOW_STATUS: Record<ScreenFlowSubflow['status'], string> = {
  covered: 'tested',
  uncovered: 'no test',
  screenFlow: 'screen Flow',
  notFound: 'not in the org',
};

/** `Name (tested), Other (no test)`, for a table cell. */
export function describeSubflows(subflows: ScreenFlowSubflow[]): string {
  return subflows.map((s) => `${s.flowName} (${SUBFLOW_STATUS[s.status]})`).join(', ');
}

/** `Class (85%), Other (no coverage)`, for a table cell. */
export function describeApexClasses(classes: ScreenFlowApexClass[]): string {
  return classes
    .map((c) => `${c.className} (${c.coveragePercent === undefined ? 'no coverage' : `${c.coveragePercent}%`})`)
    .join(', ');
}

/** Subflows no Apex test runs, which a test could cover. */
export function untestedSubflows(callees: ScreenFlowCallees | undefined): string[] {
  return (callees?.subflows ?? []).filter((s) => s.status === 'uncovered').map((s) => s.flowName);
}
