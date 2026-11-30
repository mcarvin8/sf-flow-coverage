import { XMLParser } from 'fast-xml-parser';

type Rec = Record<string, unknown>;

const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true });

const asRecord = (value: unknown): Rec | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Rec) : undefined;

/** A metadata list, which the parser gives as a single object when it holds one entry. */
const asRecords = (value: unknown): Rec[] =>
  (Array.isArray(value) ? value : [value]).map(asRecord).filter((v): v is Rec => !!v);

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const target = (connector: unknown): string | undefined => str(asRecord(connector)?.targetReference);

/** Most paths a plan lists. A Flow with more gets a note saying how many were left out. */
export const MAX_PATHS = 25;

/** Most paths counted. Past this, the plan says "at least" instead of walking every path. */
const MAX_COUNTED = 1000;

/** Element types a Flow's paths go through, with their connectors. */
const NODE_TYPES = [
  'actionCalls',
  'apexPluginCalls',
  'assignments',
  'collectionProcessors',
  'customErrors',
  'decisions',
  'loops',
  'recordCreates',
  'recordDeletes',
  'recordLookups',
  'recordRollbacks',
  'recordUpdates',
  'screens',
  'subflows',
  'transforms',
  'waits',
] as const;

type NodeType = (typeof NODE_TYPES)[number];

type Edge = {
  to?: string;
  /** Names the path: a decision outcome, a wait event, a fault, a loop with or without items. */
  choice?: string;
  /** What the tester does to take this edge. */
  instruction?: string;
  /** Details for the instruction, such as an outcome's conditions. */
  details?: string[];
  /** Leaving a loop. */
  loopExit?: boolean;
  /** A fault path: the instruction replaces the element's own step. */
  fault?: boolean;
};

type PlanNode = { name: string; type: NodeType; element: Rec; edges: Edge[] };

/** A step of a path: what the tester checks or does. */
type Step = { text: string; details: string[] };

type PlanPath = { title: string[]; steps: Step[] };

export type ScreenFlowTestPlan = {
  /** The plan, as Markdown. */
  markdown: string;
  /** Paths the plan lists. */
  pathCount: number;
  /** Paths left out past `MAX_PATHS`. */
  omittedPaths: number;
};

const label = (element: Rec): string => str(element.label) ?? str(element.name) ?? '?';

const bold = (text: string): string => `**${text.replace(/\*/g, '\\*')}**`;

function flowValue(value: unknown): string {
  const v = asRecord(value);
  if (!v) return 'nothing';
  const reference = str(v.elementReference);
  if (reference) return `{!${reference}}`;
  for (const key of ['stringValue', 'numberValue', 'booleanValue', 'dateValue', 'dateTimeValue']) {
    const raw = v[key];
    if (typeof raw === 'string') return key === 'stringValue' ? `"${raw}"` : raw;
  }
  return 'a value';
}

const OPERATORS: Record<string, string> = {
  EqualTo: 'equals',
  NotEqualTo: 'does not equal',
  GreaterThan: 'is greater than',
  GreaterThanOrEqualTo: 'is at least',
  LessThan: 'is less than',
  LessThanOrEqualTo: 'is at most',
  Contains: 'contains',
  StartsWith: 'starts with',
  EndsWith: 'ends with',
  IsChanged: 'is changed:',
  WasSet: 'was set:',
  WasSelected: 'was selected:',
  WasVisited: 'was visited:',
  In: 'is one of',
  NotIn: 'is not one of',
};

const article = (word: string): string => (/^[AEIOU]/i.test(word) ? 'an' : 'a');

/** Operators with an opposite, for spelling out the default outcome of a one-condition decision. */
const OPPOSITES: Record<string, string> = {
  EqualTo: 'NotEqualTo',
  NotEqualTo: 'EqualTo',
  GreaterThan: 'LessThanOrEqualTo',
  LessThanOrEqualTo: 'GreaterThan',
  LessThan: 'GreaterThanOrEqualTo',
  GreaterThanOrEqualTo: 'LessThan',
  In: 'NotIn',
  NotIn: 'In',
};

/** The condition that holds when `condition` doesn't, or undefined when it has no simple opposite. */
function opposite(condition: Rec): Rec | undefined {
  const operator = str(condition.operator) ?? '';
  if (operator === 'IsNull') {
    const empty = str(asRecord(condition.rightValue)?.booleanValue) !== 'false';
    return { ...condition, rightValue: { booleanValue: empty ? 'false' : 'true' } };
  }
  const flipped = OPPOSITES[operator];
  return flipped ? { ...condition, operator: flipped } : undefined;
}

/**
 * What makes a decision take its default outcome: the opposite of its only condition when it has
 * one outcome with one condition, else that none of the other outcomes match.
 */
function defaultDetails(rules: Rec[], references: References): string[] {
  if (rules.length === 0) return [];
  const conditions = asRecords(rules[0].conditions);
  const inverse = rules.length === 1 && conditions.length === 1 ? opposite(conditions[0]) : undefined;
  return inverse ? [describeCondition(inverse, references)] : ['None of the other outcomes match.'];
}

/** What a decision can refer to, in words a tester knows: Get Records results and screen inputs. */
type Reference = { kind: 'lookup'; label: string; object?: string; single: boolean } | { kind: 'input'; label: string };

type References = Map<string, Reference>;

/** Get Records elements and screen input fields, by API name, for describing conditions. */
function referencesOf(flow: Rec): References {
  const references: References = new Map();
  for (const lookup of asRecords(flow.recordLookups)) {
    const name = str(lookup.name);
    if (!name) continue;
    references.set(name, {
      kind: 'lookup',
      label: label(lookup),
      object: str(lookup.object),
      single: str(lookup.getFirstRecordOnly) === 'true',
    });
  }
  const walk = (fields: unknown): void => {
    for (const field of asRecords(fields)) {
      const name = str(field.name);
      const text = str(field.fieldText);
      if (
        name &&
        text &&
        (INPUT_TYPES.has(str(field.fieldType) ?? '') || CHOICE_TYPES.has(str(field.fieldType) ?? ''))
      ) {
        references.set(name, { kind: 'input', label: text });
      }
      walk(field.fields);
    }
  };
  for (const screen of asRecords(flow.screens)) walk(screen.fields);
  return references;
}

/**
 * A condition's left side in a tester's words: a screen input by its label, a field of a Get
 * Records result as the object's field. Anything else stays as the Flow names it.
 */
function describeReference(reference: string, references: References): string {
  const [head, ...fields] = reference.split('.');
  const known = references.get(head);
  if (known?.kind === 'input' && fields.length === 0) return bold(known.label);
  if (known?.kind === 'lookup' && fields.length > 0) {
    return `the ${known.object ?? 'record'}'s ${fields.join('.')} (from ${bold(known.label)})`;
  }
  return reference;
}

function describeCondition(condition: Rec, references: References): string {
  const reference = str(condition.leftValueReference) ?? '?';
  const operator = str(condition.operator) ?? '?';
  const right = asRecord(condition.rightValue);
  if (operator === 'IsNull') {
    const empty = str(right?.booleanValue) !== 'false';
    const lookup = references.get(reference);
    if (lookup?.kind === 'lookup') {
      const object = lookup.object ? `${lookup.object} ` : '';
      const found = lookup.single ? `${article(object || 'record')} ${object}record` : `${object}records`;
      return `${bold(lookup.label)} finds ${empty ? `no ${object}${lookup.single ? 'record' : 'records'}` : found}`;
    }
    return `${describeReference(reference, references)} is ${empty ? 'empty' : 'not empty'}`;
  }
  return `${describeReference(reference, references)} ${OPERATORS[operator] ?? operator} ${flowValue(condition.rightValue)}`;
}

function ruleDetails(rule: Rec, references: References): string[] {
  const conditions = asRecords(rule.conditions).map((condition) => describeCondition(condition, references));
  if (conditions.length <= 1) return conditions;
  const logic = str(rule.conditionLogic) ?? 'and';
  const joiner = logic === 'and' ? 'All of' : logic === 'or' ? 'Any of' : `Conditions (${logic})`;
  return [`${joiner}: ${conditions.map((c, i) => `${i + 1}. ${c}`).join('; ')}`];
}

/** How a tester can make each kind of element fail, to reach its fault path. */
const FAULT_HINTS: Partial<Record<NodeType, string>> = {
  recordCreates: 'for example with data a validation rule or required field rejects',
  recordUpdates: 'for example with data a validation rule rejects',
  recordDeletes: "for example by deleting a record the user can't delete",
  recordLookups: 'for example as a user without access to the object',
};

function edgesOf(type: NodeType, element: Rec, references: References): Edge[] {
  const edges: Edge[] = [];
  if (type === 'decisions') {
    const rules = asRecords(element.rules);
    const outcome = (name: string, details: string[]): Edge => ({
      choice: `${label(element)}: ${name}`,
      instruction: `Set up the data so ${bold(label(element))} takes the ${bold(name)} outcome.`,
      details,
    });
    for (const rule of rules)
      edges.push({ to: target(rule.connector), ...outcome(label(rule), ruleDetails(rule, references)) });
    const otherwise = str(element.defaultConnectorLabel) ?? 'Default Outcome';
    edges.push({
      to: target(element.defaultConnector),
      ...outcome(otherwise, defaultDetails(rules, references)),
    });
  } else if (type === 'loops') {
    edges.push({
      to: target(element.nextValueConnector),
      choice: `${label(element)} with items`,
      instruction: `Give ${bold(label(element))} several items.`,
    });
    edges.push({
      to: target(element.noMoreValuesConnector),
      choice: `${label(element)} with no items`,
      instruction: `Give ${bold(label(element))} no items.`,
      loopExit: true,
    });
  } else if (type === 'waits') {
    for (const event of asRecords(element.waitEvents)) {
      edges.push({
        to: target(event.connector),
        choice: `${label(element)}: ${label(event)}`,
        instruction: `Resume ${bold(label(element))} with ${bold(label(event))}.`,
      });
    }
    edges.push({
      to: target(element.defaultConnector),
      choice: `${label(element)}: default path`,
      instruction: `Let ${bold(label(element))} take its default path.`,
    });
  } else {
    edges.push({ to: target(element.connector) });
  }
  const fault = target(element.faultConnector);
  if (fault) {
    edges.push({
      to: fault,
      choice: `${label(element)} fails`,
      instruction: `Make ${bold(label(element))} fail, ${FAULT_HINTS[type] ?? 'for example with input it rejects'}.`,
      fault: true,
    });
  }
  return edges;
}

const INPUT_TYPES = new Set(['InputField', 'LargeTextArea', 'PasswordField']);
const CHOICE_TYPES = new Set(['DropdownBox', 'RadioButtons', 'MultiSelectCheckboxes', 'MultiSelectPicklist']);

/** What a tester fills in or sees on a screen, including fields inside sections. */
function screenDetails(element: Rec): string[] {
  const details: string[] = [];
  const walk = (fields: unknown): void => {
    for (const field of asRecords(fields)) {
      const type = str(field.fieldType) ?? '';
      const name = str(field.fieldText) ?? str(field.name) ?? '?';
      const required = str(field.isRequired) === 'true' ? ' (required)' : '';
      if (INPUT_TYPES.has(type)) details.push(`Enter ${bold(name)}${required}.`);
      else if (CHOICE_TYPES.has(type)) details.push(`Choose ${bold(name)}${required}.`);
      else if (type === 'ComponentInstance') {
        details.push(`Use the ${bold(str(field.extensionName) ?? name)} component${required}.`);
      } else if (type === 'ObjectProvided') {
        details.push(`Fill in the ${bold(str(field.objectFieldReference) ?? name)} field${required}.`);
      }
      walk(field.fields);
    }
  };
  walk(element.fields);
  return details;
}

/** `Apex action` for `apex`, else `<type> action`. */
function actionKind(actionType: string | undefined): string {
  if (!actionType) return 'action';
  return `${actionType === 'apex' ? 'Apex' : actionType} action`;
}

/** The step for reaching an element. Undefined for decisions, whose outcome instruction says it all. */
function stepFor(node: PlanNode): Step | undefined {
  const { element, type } = node;
  const name = bold(label(element));
  const object = str(element.object) ?? str(element.inputReference);
  switch (type) {
    case 'screens':
      return { text: `Screen ${name} shows. Check its text and fields.`, details: screenDetails(element) };
    case 'decisions':
      return undefined;
    case 'recordLookups': {
      if (str(element.getFirstRecordOnly) === 'true') {
        const record = object ? `${article(object)} ${object} record` : 'a record';
        return { text: `${name} gets ${record}. Check it finds the one you expect.`, details: [] };
      }
      return {
        text: `${name} gets ${object ? `${object} records` : 'records'}. Check it finds the ones you expect.`,
        details: [],
      };
    }
    case 'recordCreates':
      return {
        text: `${name} creates ${object ? `${object} records` : 'records'}. Check the new records.`,
        details: [],
      };
    case 'recordUpdates':
      return {
        text: `${name} updates ${object ? `${object} records` : 'records'}. Check the changed fields.`,
        details: [],
      };
    case 'recordDeletes':
      return { text: `${name} deletes ${object ? `${object} records` : 'records'}. Check they're gone.`, details: [] };
    case 'subflows':
      return { text: `${name} runs the subflow ${bold(str(element.flowName) ?? '?')}.`, details: [] };
    case 'actionCalls':
    case 'apexPluginCalls': {
      const action = str(element.actionName) ?? str(element.apexClass);
      const kind = type === 'apexPluginCalls' ? 'Apex plugin' : actionKind(str(element.actionType));
      return { text: `${name} runs the ${kind}${action ? ` ${bold(action)}` : ''}. Check its result.`, details: [] };
    }
    case 'loops':
      return { text: `Loop ${name} goes through ${str(element.collectionReference) ?? 'a collection'}.`, details: [] };
    case 'waits':
      return { text: `${name} pauses the Flow until an event resumes it.`, details: [] };
    case 'customErrors':
      return { text: `${name} shows an error. Check the message.`, details: [] };
    default:
      return { text: `${name} runs.`, details: [] };
  }
}

/**
 * Every path from the start, following each decision outcome, wait event and fault path once.
 * A loop's body is walked once, then the path leaves the loop. A path that comes back to an
 * element it already passed (other than a loop) ends there. Stops counting at `MAX_COUNTED`.
 */
function walkPaths(
  nodes: Map<string, PlanNode>,
  start: string | undefined,
): { paths: PlanPath[]; total: number; capped: boolean } {
  const paths: PlanPath[] = [];
  let total = 0;
  const finish = (path: PlanPath, text: string): void => {
    total++;
    if (paths.length < MAX_PATHS) paths.push({ ...path, steps: [...path.steps, { text, details: [] }] });
  };
  const walk = (name: string | undefined, path: PlanPath, seen: Set<string>, exited: Set<string>): void => {
    if (total >= MAX_COUNTED) return;
    const node = name === undefined ? undefined : nodes.get(name);
    if (!node) return finish(path, 'The Flow finishes.');
    if (seen.has(node.name)) {
      if (node.type === 'loops' && !exited.has(node.name)) {
        // Back from the loop's body: leave the loop after its last item.
        const exit = node.edges.find((e) => e.loopExit);
        return walk(exit?.to, path, seen, new Set([...exited, node.name]));
      }
      return finish(path, `The Flow goes back to ${bold(label(node.element))}.`);
    }
    const nextSeen = new Set([...seen, node.name]);
    const step = stepFor(node);
    for (const edge of node.edges) {
      const steps = step && !edge.fault ? [...path.steps, step] : [...path.steps];
      if (edge.instruction) steps.push({ text: edge.instruction, details: edge.details ?? [] });
      const title = edge.choice ? [...path.title, edge.choice] : path.title;
      const nextExited = node.type === 'loops' && edge.loopExit ? new Set([...exited, node.name]) : exited;
      walk(edge.to, { title, steps }, nextSeen, nextExited);
    }
  };
  walk(start, { title: [], steps: [] }, new Set(), new Set());
  return { paths, total, capped: total >= MAX_COUNTED };
}

/**
 * A manual test plan for a screen Flow, which no Apex test can run: one checklist per path through
 * its screens, decision outcomes, wait events and fault paths, for a tester to click through.
 */
export function screenFlowTestPlan(flowName: string, xml: string): ScreenFlowTestPlan {
  const flow = asRecord(asRecord(parser.parse(xml))?.Flow);
  if (!flow) throw new Error(`${flowName} is not a Flow metadata file.`);
  const references = referencesOf(flow);
  const nodes = new Map<string, PlanNode>();
  for (const type of NODE_TYPES) {
    for (const element of asRecords(flow[type])) {
      const name = str(element.name);
      if (name) nodes.set(name, { name, type, element, edges: edgesOf(type, element, references) });
    }
  }
  const hasLoops = [...nodes.values()].some((node) => node.type === 'loops');
  const start = target(asRecord(flow.start)?.connector) ?? str(flow.startElementReference);
  const { paths, total, capped } = walkPaths(nodes, start);

  const title = str(flow.label) ?? flowName;
  const lines = [
    `# Test plan: ${title}`,
    '',
    `Manual test plan for the screen Flow \`${flowName}\`, generated by \`sf flowcov scaffold\` from its metadata. Apex tests can't run a Flow with screens, so test it by hand: run it in a sandbox (from Flow Builder's Debug button, or wherever users launch it) once per path, and tick each step.`,
    '',
    `${capped ? 'At least ' : ''}${total} path(s) through its screens, decision outcomes, and fault paths.${hasLoops ? ' Each loop is followed once with several items and once with none.' : ''}`,
    '',
  ];
  paths.forEach((path, index) => {
    lines.push(`## Path ${index + 1}: ${path.title.length > 0 ? path.title.join(', then ') : 'straight through'}`, '');
    for (const step of path.steps) {
      lines.push(`- [ ] ${step.text}`);
      for (const detail of step.details) lines.push(`  - ${detail}`);
    }
    lines.push('');
  });
  if (total > paths.length) {
    lines.push(
      `${capped ? 'At least ' : ''}${total - paths.length} more path(s) aren't listed. Consider splitting the Flow, or moving logic into autolaunched subflows that Apex tests can cover.`,
      '',
    );
  }
  return { markdown: `${lines.join('\n').trimEnd()}\n`, pathCount: paths.length, omittedPaths: total - paths.length };
}
