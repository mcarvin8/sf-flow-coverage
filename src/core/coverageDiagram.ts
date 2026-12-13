import { EXECUTABLE_ELEMENT_TYPES } from './flowFingerprint.js';

/**
 * A Flow's elements and the connectors between them, enough to draw it. Built from the Tooling
 * API's `Flow.Metadata` JSON (or a parsed metadata file), so it matches the version the org's
 * coverage belongs to.
 */
export type FlowDiagramGraph = {
  nodes: FlowDiagramNode[];
  edges: FlowDiagramEdge[];
  /** What starts the Flow, such as `Installation__c created or updated, before save`. */
  trigger?: string;
};

export type FlowDiagramNode = { name: string; label: string; type: string };

/** `from` is `START` for the start element's connectors; `to` is `END` where a path ends the Flow. */
export type FlowDiagramEdge = { from: string; to: string; label?: string | undefined; fault?: boolean };

/** Most elements drawn. Larger Flows are hard to read as a diagram, and GitHub stops rendering very large ones. */
export const MAX_DIAGRAM_ELEMENTS = 60;

export const START_NODE = 'START';

export const END_NODE = 'END';

type Rec = Record<string, unknown>;

const asRecord = (value: unknown): Rec | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : undefined;

/** A metadata list, which an XML parser gives as a single object when it holds one entry. */
const asRecords = (value: unknown): Rec[] =>
  (Array.isArray(value) ? value : [value]).map(asRecord).filter((v): v is Rec => !!v);

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const target = (connector: unknown): string | undefined => str(asRecord(connector)?.targetReference);

const TYPE_LABELS: Record<string, string> = {
  actionCalls: 'Action',
  apexPluginCalls: 'Apex Plug-in',
  assignments: 'Assignment',
  collectionProcessors: 'Collection',
  customErrors: 'Custom Error',
  decisions: 'Decision',
  loops: 'Loop',
  orchestratedStages: 'Stage',
  recordCreates: 'Create Records',
  recordDeletes: 'Delete Records',
  recordLookups: 'Get Records',
  recordRollbacks: 'Roll Back Records',
  recordUpdates: 'Update Records',
  screens: 'Screen',
  steps: 'Step',
  subflows: 'Subflow',
  transforms: 'Transform',
  waits: 'Wait',
};

function edgesOf(type: string, name: string, element: Rec): FlowDiagramEdge[] {
  const edges: Array<{ to: string | undefined; label?: string | undefined; fault?: boolean }> = [];
  if (type === 'decisions') {
    for (const rule of asRecords(element.rules)) {
      edges.push({ to: target(rule.connector), label: str(rule.label) ?? str(rule.name) });
    }
    edges.push({
      to: target(element.defaultConnector),
      label: str(element.defaultConnectorLabel) ?? 'Default Outcome',
    });
  } else if (type === 'loops') {
    edges.push({ to: target(element.nextValueConnector), label: 'For each item' });
    edges.push({ to: target(element.noMoreValuesConnector), label: 'After last item' });
  } else if (type === 'waits') {
    for (const event of asRecords(element.waitEvents)) {
      edges.push({ to: target(event.connector), label: str(event.label) ?? str(event.name) });
    }
    edges.push({ to: target(element.defaultConnector), label: str(element.defaultConnectorLabel) ?? 'Default Path' });
  } else {
    edges.push({ to: target(element.connector) });
  }
  const fault = target(element.faultConnector);
  if (fault) edges.push({ to: fault, label: 'Fault', fault: true });
  // A connector with no target ends the Flow there.
  return edges.map(({ to, ...rest }) => ({ ...rest, from: name, to: to ?? END_NODE }));
}

const RECORD_TRIGGERS: Record<string, string> = {
  Create: 'created',
  Update: 'updated',
  CreateAndUpdate: 'created or updated',
  Delete: 'deleted',
};

const TRIGGER_TIMES: Record<string, string> = {
  RecordBeforeSave: 'before save',
  RecordAfterSave: 'after save',
  RecordBeforeDelete: 'before delete',
};

/** What starts the Flow, in words, from its start element. */
function triggerOf(flow: Rec, start: Rec | undefined): string | undefined {
  const triggerType = str(start?.triggerType);
  const object = str(start?.object);
  if (triggerType && TRIGGER_TIMES[triggerType]) {
    const event = RECORD_TRIGGERS[str(start?.recordTriggerType) ?? ''] ?? 'saved';
    return `${object ?? 'Record'} ${event}, ${TRIGGER_TIMES[triggerType]}`;
  }
  if (triggerType === 'Scheduled') return object ? `Scheduled, for ${object} records` : 'Scheduled';
  if (triggerType === 'PlatformEvent') return `Platform event${object ? ` ${object}` : ''}`;
  const processType = str(flow.processType);
  return processType === 'AutoLaunchedFlow' ? 'Autolaunched' : processType;
}

/** The elements and connectors of a Flow version's metadata. */
export function diagramGraphFromMetadata(metadata: unknown): FlowDiagramGraph {
  const flow = asRecord(metadata) ?? {};
  const nodes: FlowDiagramNode[] = [];
  const edges: FlowDiagramEdge[] = [];
  for (const type of EXECUTABLE_ELEMENT_TYPES) {
    for (const element of asRecords(flow[type])) {
      const name = str(element.name);
      if (!name) continue;
      nodes.push({ name, label: str(element.label) ?? name, type: TYPE_LABELS[type] ?? type });
      edges.push(...edgesOf(type, name, element));
    }
  }
  const start = asRecord(flow.start);
  const first = target(start?.connector) ?? str(flow.startElementReference);
  if (first) edges.push({ from: START_NODE, to: first });
  for (const path of asRecords(start?.scheduledPaths)) {
    const to = target(path.connector);
    if (to) edges.push({ from: START_NODE, to, label: str(path.label) ?? str(path.name) });
  }
  // The JSON connects ends of paths to end elements (END_ELEMENT_1) that the XML leaves out;
  // both are drawn as an end.
  const known = new Set([...nodes.map((node) => node.name), END_NODE]);
  const graph: FlowDiagramGraph = {
    nodes,
    edges: edges.map((edge) => (known.has(edge.to) ? edge : { ...edge, to: END_NODE })),
  };
  const trigger = triggerOf(flow, start);
  if (trigger) graph.trigger = trigger;
  return graph;
}

/** Text inside a quoted Mermaid label, with the characters that would end it escaped. */
function mermaidText(text: string): string {
  return text.replace(/"/g, '#quot;').replace(/</g, '#lt;').replace(/>/g, '#gt;').replace(/\s+/g, ' ');
}

function shape(node: FlowDiagramNode, text: string): string {
  if (node.type === 'Decision') return `{"${text}"}`;
  if (node.type === 'Loop') return `{{"${text}"}}`;
  return `["${text}"]`;
}

/** How tests ran an element: by the test in question, only by other tests, or not at all. */
type ElementRun = 'covered' | 'other' | 'uncovered';

const RUN_ICONS: Record<ElementRun, string> = { covered: '✅', other: '🔷', uncovered: '❌' };
const RUN_STYLES: Record<ElementRun, string> = {
  covered: 'fill:#dafbe1,stroke:#1a7f37,color:#1f2328',
  other: 'fill:#ddf4ff,stroke:#0969da,color:#1f2328',
  uncovered: 'fill:#ffebe9,stroke:#cf222e,color:#1f2328,stroke-dasharray:5 3',
};

/** Draws the Flow with each element marked by `runOf`. Undefined when it has more than `max` elements. */
function drawDiagram(
  graph: FlowDiagramGraph,
  runOf: (lowerCaseName: string) => ElementRun,
  runs: readonly ElementRun[],
  max: number,
): string | undefined {
  if (graph.nodes.length === 0 || graph.nodes.length > max) return undefined;
  // Element API names can be Mermaid keywords (`end`), so nodes get ids of their own.
  const ids = new Map(graph.nodes.map((node, index) => [node.name, `e${index}`]));
  ids.set(START_NODE, 'start');
  const start = graph.trigger ? `Start<br/>${mermaidText(graph.trigger)}` : 'Start';
  const lines = ['flowchart TD', `  start(["${start}"])`];
  for (const node of graph.nodes) {
    const run = runOf(node.name.toLowerCase());
    const text = `${RUN_ICONS[run]} ${mermaidText(node.type)}<br/>${mermaidText(node.label)}`;
    lines.push(`  ${ids.get(node.name)}${shape(node, text)}:::${run}`);
  }
  // Each path end gets an end node of its own, so arrows don't cross the diagram to reach one.
  let ends = 0;
  for (const edge of graph.edges) {
    const arrow = edge.fault ? '-.->' : '-->';
    const label = edge.label ? `|"${mermaidText(edge.label)}"|` : '';
    let to = ids.get(edge.to);
    if (edge.to === END_NODE) {
      to = `stop${ends++}`;
      lines.push(`  ${to}(("End")):::stop`);
    }
    lines.push(`  ${ids.get(edge.from)} ${arrow}${label} ${to}`);
  }
  lines.push(...runs.map((run) => `  classDef ${run} ${RUN_STYLES[run]}`));
  if (ends > 0) lines.push('  classDef stop fill:#eaeef2,stroke:#59636e,color:#1f2328');
  return lines.join('\n');
}

/**
 * A Mermaid flowchart of the Flow, each element marked as run by a test or not, for a pull
 * request comment or job summary. Elements are marked with an icon as well as a color, so the
 * diagram reads without color. Undefined when the Flow has more than `max` elements.
 */
export function coverageDiagram(
  graph: FlowDiagramGraph,
  coveredElementNames: readonly string[],
  max = MAX_DIAGRAM_ELEMENTS,
): string | undefined {
  // FlowElementTestCoverage reports element names in lower case.
  const covered = new Set(coveredElementNames.map((name) => name.toLowerCase()));
  return drawDiagram(graph, (name) => (covered.has(name) ? 'covered' : 'uncovered'), ['covered', 'uncovered'], max);
}

/**
 * A Mermaid flowchart of the Flow as one test sees it, for a developer writing that test: each
 * element marked ✅ when this test runs it, 🔷 when only other tests do, and ❌ when no test does.
 * `thisTest` is the elements the test ran (`getTestMethodCoverage`), `allTests` the elements any test
 * ran (`getFlowCoverage`); names are compared without case. Undefined when the Flow has more than
 * `max` elements.
 */
export function testCoverageDiagram(
  graph: FlowDiagramGraph,
  thisTest: readonly string[],
  allTests: readonly string[],
  max = MAX_DIAGRAM_ELEMENTS,
): string | undefined {
  const mine = new Set(thisTest.map((name) => name.toLowerCase()));
  const any = new Set(allTests.map((name) => name.toLowerCase()));
  return drawDiagram(
    graph,
    (name) => (mine.has(name) ? 'covered' : any.has(name) ? 'other' : 'uncovered'),
    ['covered', 'other', 'uncovered'],
    max,
  );
}
