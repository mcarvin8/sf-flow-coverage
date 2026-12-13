import type { FlowDiagramGraph } from './coverageDiagram.js';
import type { FlowFingerprint } from './flowFingerprint.js';
import type { FlowGraph } from './flowGraph.js';

/** A Flow element no Apex test ran. */
export type UncoveredElement = {
  /** Element API name, as in the Flow's metadata. */
  name: string;
  /** Element type, such as `decision` or `recordUpdate`. */
  type: string;
};

/** One Apex test method that ran a Flow version. */
export type FlowTestRef = {
  className: string;
  methodName: string;
};

/** One Flow version a single test method ran, and how much of it. */
export type TestMethodFlow = {
  /** Flow API name, prefixed with `namespace__` for managed Flows. */
  flowName: string;
  flowVersionId: string;
  versionNumber?: number;
  processType: string;
  status?: string;
  /** True when the Flow counts toward the deploy-as-active coverage requirement. */
  counted: boolean;
  /** Elements this test method ran. */
  elementsCovered: number;
  elementsTotal: number;
  /** Lowercased names of the elements this test method ran, when the org reports them. */
  coveredElementNames?: string[];
};

/** The Flows one Apex test method ran, from the coverage its last run recorded. */
export type TestMethodCoverage = FlowTestRef & {
  /** Sorted by Flow name. */
  flows: TestMethodFlow[];
};

/** Coverage of a single Flow version, as reported by the coverage source. */
export type FlowCoverage = {
  /** Flow API name, prefixed with `namespace__` for managed Flows. */
  flowName: string;
  flowVersionId: string;
  versionNumber?: number;
  processType: string;
  status?: string;
  /** True when at least one Apex test ran this Flow version. */
  covered: boolean;
  elementsCovered: number;
  elementsTotal: number;
  /** Elements covered across all tests, 0-100. */
  elementCoveragePercent: number;
  tests: FlowTestRef[];
  /**
   * Lowercased names of the elements any test ran (FlowElementTestCoverage reports them in lower
   * case). Undefined when element coverage can't be read.
   */
  coveredElementNames?: string[];
  /**
   * Lowercased names of the elements no test ran, when the source reports those instead of the
   * covered ones (a deployment result does). Undefined when it doesn't.
   */
  uncoveredElementNames?: string[];
  /**
   * How this version relates to the Flow's other versions, when known (set by `getFlowCoverage`):
   * - `current`: it is the active version and the latest one.
   * - `noActiveVersion`: no version is active; this is the latest, inactive version.
   * - `newerInactiveVersion`: it is active, but a newer inactive version exists.
   */
  versionState?: FlowVersionState;
  /** Version number of the Flow's latest version, when it differs from `versionNumber`. */
  latestVersionNumber?: number;
};

export type FlowVersionState = 'current' | 'noActiveVersion' | 'newerInactiveVersion';

/**
 * Where Flow coverage comes from. Today the only implementation reads FlowTestCoverage
 * through the Tooling API; this seam exists so Flow Builder Test Mode coverage can be
 * added if Salesforce exposes it or starts counting it toward deploy-as-active.
 */
export type CoverageSource = {
  /** Every active Flow version that counts toward the deploy-as-active coverage requirement. */
  listActiveCountedFlows(): Promise<FlowCoverage[]>;
  /**
   * Coverage for the named Flows (active version, else latest), with `versionState` set.
   * Names missing from the org are omitted.
   */
  getFlowCoverage(flowNames: string[]): Promise<FlowCoverage[]>;
  /**
   * Fingerprint of a Flow version's content, to compare with source. Undefined when the
   * source can't read the version's content.
   */
  getFlowFingerprint?(flowVersionId: string): Promise<FlowFingerprint | undefined>;
  /**
   * Whether the org has any Flow coverage at all, for any Flow version. False usually means
   * Apex tests ran without code coverage on.
   */
  hasAnyFlowCoverage?(): Promise<boolean>;
  /**
   * How many Flows count toward the requirement although no version of them is active: the latest
   * version is inactive and a test covers it. Salesforce counts these as covered. Undefined when
   * the source can't tell.
   */
  countCoveredInactiveVersions?(): Promise<number | undefined>;
  /**
   * Every active screen Flow version. Screen Flows don't count toward the requirement and Apex
   * tests can't run them; they're listed so the gap is visible.
   */
  listActiveScreenFlows?(): Promise<ActiveFlowVersion[]>;
  /**
   * The subflows and invocable Apex a Flow version calls, read from its content. Undefined when
   * the source can't read the version's content.
   */
  getFlowCallees?(flowVersionId: string): Promise<FlowCallees | undefined>;
  /**
   * Line coverage, 0-100, of the named Apex classes (`ns__Class` for a managed class). Classes
   * with no coverage recorded are left out.
   */
  getApexClassCoverage?(classNames: string[]): Promise<Map<string, number>>;
  /**
   * For each test method of the named Apex test classes (`ns.Class` or `ns__Class` for a managed
   * class) that ran a Flow, the Flows it ran and the elements it reached on its own: each Flow's
   * active version, or its latest when none is active. Methods that ran no such version are left
   * out. Sorted by class, then method.
   */
  getTestMethodCoverage?(classNames: string[]): Promise<TestMethodCoverage[]>;
  /**
   * The elements and connectors of a Flow version, read from its content, to draw it. Undefined
   * when the source can't read the version's content.
   */
  getFlowDiagramGraph?(flowVersionId: string): Promise<FlowDiagramGraph | undefined>;
};

/** What a Flow calls directly, and its own logic elements, read from its content. */
export type FlowCallees = {
  /** API names of the subflows it calls. */
  subflows: string[];
  /** Invocable Apex classes its actions call (`ns__Class` for a managed class). */
  apexClasses: string[];
  /** Get, Create, Update, and Delete Records, decisions, and assignments in the Flow itself. */
  logic: UncoveredElement[];
};

/** A subflow a screen Flow calls, and whether an Apex test runs it. */
export type ScreenFlowSubflow = {
  flowName: string;
  /** `screenFlow`: a subflow with screens, which no test can run. `notFound`: not in the org. */
  status: 'covered' | 'uncovered' | 'screenFlow' | 'notFound';
};

/** An invocable Apex class a screen Flow calls. */
export type ScreenFlowApexClass = {
  className: string;
  /** Line coverage, 0-100. Undefined when the org has no coverage recorded for the class. */
  coveragePercent?: number;
};

/** The testable parts of a screen Flow, and the logic in it that no test can reach. */
export type ScreenFlowCallees = {
  subflows: ScreenFlowSubflow[];
  apexClasses: ScreenFlowApexClass[];
  /** Logic elements in the screen Flow itself. Moving them into an autolaunched subflow makes them testable. */
  logic: UncoveredElement[];
};

/** An active Flow version, without coverage. */
export type ActiveFlowVersion = {
  /** Flow API name, prefixed with `namespace__` for managed Flows. */
  flowName: string;
  flowVersionId: string;
  versionNumber?: number;
};

/** Runs a Tooling API SOQL query and returns every record (all pages). */
export type ToolingQuery = <T extends Record<string, unknown>>(soql: string) => Promise<T[]>;

export type FlowFilter = {
  field: string;
  operator: string;
  /** Apex literal for the filter value, when it can be expressed as one. */
  apexValue?: string;
  /** Raw value text, for TODO comments. */
  rawValue?: string;
};

export type FlowVariable = {
  name: string;
  dataType: string;
  isInput: boolean;
  isOutput: boolean;
  isCollection: boolean;
  objectType?: string;
  apexClass?: string;
};

/** The parts of a Flow's metadata XML the tool needs. */
export type FlowMetadata = {
  name: string;
  label?: string;
  processType?: string;
  status?: string;
  /** start.triggerType: RecordAfterSave, RecordBeforeSave, RecordBeforeDelete, PlatformEvent, Scheduled. */
  triggerType?: string;
  /** start.recordTriggerType: Create, Update, CreateAndUpdate, Delete. */
  recordTriggerType?: string;
  /** start.object: the triggering sObject or platform event. */
  object?: string;
  filters: FlowFilter[];
  filterLogic?: string;
  filterFormula?: string;
  /** The Flow's elements, for working out what a test can assert. */
  graph?: FlowGraph;
  /** Fields the Flow reads from each record variable, by variable name. */
  recordReads?: Record<string, string[]>;
  variables: FlowVariable[];
};

export type ReadinessFlow = {
  flowName: string;
  processType: string;
  versionNumber?: number;
  covered: boolean;
  elementCoveragePercent: number;
  tests: FlowTestRef[];
  /** Commits that touched the Flow's source file, when the project is a git repo. */
  changes?: number;
  /** Elements no test ran, for Flows some test runs. Undefined when they can't be read. */
  uncoveredElements?: UncoveredElement[];
};

/** An active screen Flow, which no Apex test can run. */
export type ReadinessScreenFlow = ActiveFlowVersion & {
  /** Commits that touched the Flow's source file, when the project is a git repo. */
  changes?: number;
  /** What it calls and their coverage. Undefined when the version's content can't be read. */
  callees?: ScreenFlowCallees;
};

export type ReadinessResult = {
  threshold: number;
  /** True when no threshold was given, so the usual 75% was used. Production can set another. */
  thresholdAssumed: boolean;
  /** Active counted Flows. */
  totalFlows: number;
  /** Active counted Flows a test runs. */
  coveredFlows: number;
  uncoveredFlows: number;
  /** Active Flows with a test, 0-100. */
  coveragePercent: number;
  /**
   * Coverage as Salesforce calculates it, 0-100: versions with coverage (active ones, and latest
   * inactive ones) divided by active versions without coverage plus versions with coverage.
   * `ready` and `flowsNeeded` go by this. Equals `coveragePercent` when no inactive version has coverage.
   */
  salesforceCoveragePercent: number;
  /** Latest inactive versions with coverage, which Salesforce counts as covered. */
  coveredInactiveVersions: number;
  ready: boolean;
  /** Additional Flows that need a test to reach the threshold. */
  flowsNeeded: number;
  /** Active Process Builder processes among the counted Flows. Salesforce no longer supports Process Builder. */
  processBuilderProcesses: number;
  /** Whether "Deploy processes and flows as active" is on. Undefined when it could not be read. */
  deployAsActive?: boolean;
  /** Whether the org is a sandbox or scratch org, where the setting doesn't apply. Undefined when unknown. */
  isSandbox?: boolean;
  /** Problems with the report as a whole, such as no Flow coverage recorded in the org. */
  warnings: string[];
  /** Uncovered first (most-changed first), then covered. */
  flows: ReadinessFlow[];
  /**
   * Active screen Flows, most-changed first. They don't count toward the threshold and no Apex
   * test can run them, so they need testing by hand.
   */
  screenFlows: ReadinessScreenFlow[];
};

/** `review`: a changed screen Flow, which no Apex test can run; it doesn't fail the gate. */
export type GateStatus = 'pass' | 'fail' | 'skip' | 'review';

export type GateFlowResult = {
  flowName: string;
  status: GateStatus;
  reason: string;
  path?: string;
  versionNumber?: number;
  elementCoveragePercent?: number;
  tests: FlowTestRef[];
  /** Problems that don't change `status`, such as an org version that differs from source. */
  warnings?: string[];
  /** Elements no test ran, for Flows some test runs. Undefined when they can't be read. */
  uncoveredElements?: UncoveredElement[];
  /** For a screen Flow: what it calls and their coverage, when checked. */
  callees?: ScreenFlowCallees;
  /** Mermaid flowchart of the Flow with each element marked as run by a test or not (`--diagram`). */
  diagram?: string;
  /** Why the Flow has no diagram although `--diagram` asked for one, such as too many elements. */
  diagramNote?: string;
  /** The file the diagram was written to (`--diagram-dir`). */
  diagramPath?: string;
};

/** What the gate does when the org's Flow content differs from source. */
export type ContentCheck = 'warn' | 'fail' | 'off';

/** What the gate does when a changed screen Flow calls a subflow no Apex test runs. */
export type ScreenFlowCheck = 'warn' | 'fail' | 'off';

/** Which changed Flows the gate draws as coverage diagrams: those tests run only in part, all, or none. */
export type DiagramMode = 'uncovered' | 'all' | 'off';

export type GateResult = {
  passed: boolean;
  minElementCoverage: number;
  flows: GateFlowResult[];
  /** Problems with the run as a whole, such as no Flow coverage recorded in the org. */
  warnings: string[];
};

export type TransformResult = {
  /** Each coverage report written. */
  files: Array<{ format: string; path: string }>;
  /** Flows in the reports, with their element counts. */
  flows: Array<{ flowName: string; path: string; elementsCovered: number; elementsTotal: number }>;
  /** Active Flows left out of the reports, and why. */
  skipped: Array<{ flowName: string; reason: string }>;
  /** Flows whose source file may not match the version the org covered. */
  warnings: string[];
};

/** Something a generated test leaves for a person (or an agent) to fill in. */
export type ApexTodo = {
  /** The test method it's in; none for the class header. */
  method?: string;
  /** What it's about, when the TODO says: `validation rule`, `lookup filter`, `record type`, and so on. */
  kind?: string;
  text: string;
};

export type ScaffoldedTest = {
  flowName: string;
  className: string;
  path: string;
  /** The TODOs in the generated class. */
  todos: ApexTodo[];
};

export type ScaffoldResult = {
  created: ScaffoldedTest[];
  skipped: Array<{ flowName: string; reason: string }>;
  /**
   * Fields each Flow uses that the org describe doesn't show, so the user who ran scaffold can't
   * see them. A Flow that touches them as such a user fails with "fields being inaccessible".
   */
  inaccessibleFields: Array<{ flowName: string; object: string; fields: string[] }>;
  /** Manual test plans written for screen Flows, which Apex tests can't run. */
  testPlans: ScaffoldedTestPlan[];
};

/** A Markdown checklist of the paths through a screen Flow, for testing it by hand. */
export type ScaffoldedTestPlan = {
  flowName: string;
  path: string;
  /** Paths the plan lists. */
  pathCount: number;
  /** Paths left out because the Flow has too many to list. */
  omittedPaths: number;
};
