import { describe, expect, it } from 'vitest';

import {
  coverageDiagram,
  diagramGraphFromMetadata,
  type FlowDiagramGraph,
  testCoverageDiagram,
} from '../../src/core/coverageDiagram.js';

const to = (targetReference: string) => ({ targetReference });

describe('diagramGraphFromMetadata', () => {
  it('reads each element and the connectors between them, with their labels, and where paths end', () => {
    const graph = diagramGraphFromMetadata({
      processType: 'AutoLaunchedFlow',
      start: {
        connector: to('Get'),
        scheduledPaths: [{ name: 'Later', label: 'One day later', connector: to('Wait_1') }, { name: 'Nowhere' }],
      },
      recordLookups: [{ name: 'Get', label: 'Get Items', connector: to('Check'), faultConnector: to('END_ELEMENT_1') }],
      decisions: [
        {
          name: 'Check',
          label: 'Any items?',
          rules: [{ name: 'Yes', label: 'Has items', connector: to('Each') }, { name: 'Unlabeled' }],
          defaultConnector: to('END_ELEMENT_1'),
          defaultConnectorLabel: 'No items',
        },
      ],
      loops: [{ name: 'Each', label: 'Each item', nextValueConnector: to('Log'), noMoreValuesConnector: to('Save') }],
      assignments: [{ name: 'Log', connector: to('Each') }],
      recordUpdates: [{ name: 'Save', label: 'Save' }],
      waits: [
        {
          name: 'Wait_1',
          label: 'Wait',
          waitEvents: [{ name: 'Ready', label: 'Ready', connector: to('Save') }],
          defaultConnector: to('Save'),
          defaultConnectorLabel: 'Timed out',
        },
      ],
      variables: [{ name: 'notAnElement' }],
      ends: [{ name: 'END_ELEMENT_1' }],
    });
    expect(graph.nodes).toEqual([
      { name: 'Log', label: 'Log', type: 'Assignment' },
      { name: 'Check', label: 'Any items?', type: 'Decision' },
      { name: 'Each', label: 'Each item', type: 'Loop' },
      { name: 'Get', label: 'Get Items', type: 'Get Records' },
      { name: 'Save', label: 'Save', type: 'Update Records' },
      { name: 'Wait_1', label: 'Wait', type: 'Wait' },
    ]);
    expect(graph.edges).toEqual([
      { from: 'Log', to: 'Each' },
      { from: 'Check', to: 'Each', label: 'Has items' },
      { from: 'Check', to: 'END', label: 'Unlabeled' },
      { from: 'Check', to: 'END', label: 'No items' },
      { from: 'Each', to: 'Log', label: 'For each item' },
      { from: 'Each', to: 'Save', label: 'After last item' },
      { from: 'Get', to: 'Check' },
      { from: 'Get', to: 'END', label: 'Fault', fault: true },
      { from: 'Save', to: 'END' },
      { from: 'Wait_1', to: 'Save', label: 'Ready' },
      { from: 'Wait_1', to: 'Save', label: 'Timed out' },
      { from: 'START', to: 'Get' },
      { from: 'START', to: 'Wait_1', label: 'One day later' },
    ]);
    expect(graph.trigger).toBe('Autolaunched');
  });

  it('reads one-entry lists given as objects, and older Flows that name their first element', () => {
    const graph = diagramGraphFromMetadata({
      startElementReference: 'Only',
      assignments: { name: 'Only', label: 'Only one' },
    });
    expect(graph).toEqual({
      nodes: [{ name: 'Only', label: 'Only one', type: 'Assignment' }],
      edges: [
        { from: 'Only', to: 'END' },
        { from: 'START', to: 'Only' },
      ],
    });
    expect(diagramGraphFromMetadata(undefined)).toEqual({ nodes: [], edges: [] });
  });

  it('says what starts the Flow', () => {
    const trigger = (start: Record<string, unknown>, processType = 'AutoLaunchedFlow') =>
      diagramGraphFromMetadata({ processType, start }).trigger;
    expect(trigger({ triggerType: 'RecordBeforeSave', recordTriggerType: 'CreateAndUpdate', object: 'Case' })).toBe(
      'Case created or updated, before save',
    );
    expect(trigger({ triggerType: 'RecordAfterSave', recordTriggerType: 'Create', object: 'Case' })).toBe(
      'Case created, after save',
    );
    expect(trigger({ triggerType: 'RecordBeforeDelete', recordTriggerType: 'Delete', object: 'Case' })).toBe(
      'Case deleted, before delete',
    );
    expect(trigger({ triggerType: 'RecordAfterSave' })).toBe('Record saved, after save');
    expect(trigger({ triggerType: 'Scheduled', object: 'Case' })).toBe('Scheduled, for Case records');
    expect(trigger({ triggerType: 'Scheduled' })).toBe('Scheduled');
    expect(trigger({ triggerType: 'PlatformEvent', object: 'Order_Event__e' })).toBe('Platform event Order_Event__e');
    expect(trigger({ triggerType: 'PlatformEvent' })).toBe('Platform event');
    expect(trigger({}, 'Workflow')).toBe('Workflow');
    expect(diagramGraphFromMetadata({}).trigger).toBeUndefined();
  });
});

describe('coverageDiagram', () => {
  const graph: FlowDiagramGraph = {
    nodes: [
      { name: 'end', label: 'Is it "big" <yes>?', type: 'Decision' },
      { name: 'Each', label: 'Each', type: 'Loop' },
      { name: 'Save', label: 'Save', type: 'Update Records' },
    ],
    edges: [
      { from: 'START', to: 'end' },
      { from: 'end', to: 'Each', label: 'Yes "really"' },
      { from: 'end', to: 'END', label: 'No' },
      { from: 'Each', to: 'Save' },
      { from: 'Save', to: 'end', label: 'Fault', fault: true },
      { from: 'Save', to: 'END' },
    ],
    trigger: 'Case <new>',
  };

  it('marks each element as run by a test or not, by icon and by color, with an end for each path that ends', () => {
    expect(coverageDiagram(graph, ['END', 'save'])).toBe(`flowchart TD
  start(["Start<br/>Case #lt;new#gt;"])
  e0{"✅ Decision<br/>Is it #quot;big#quot; #lt;yes#gt;?"}:::covered
  e1{{"❌ Loop<br/>Each"}}:::uncovered
  e2["✅ Update Records<br/>Save"]:::covered
  start --> e0
  e0 -->|"Yes #quot;really#quot;"| e1
  stop0(("End")):::stop
  e0 -->|"No"| stop0
  e1 --> e2
  e2 -.->|"Fault"| e0
  stop1(("End")):::stop
  e2 --> stop1
  classDef covered fill:#dafbe1,stroke:#1a7f37,color:#1f2328
  classDef uncovered fill:#ffebe9,stroke:#cf222e,color:#1f2328,stroke-dasharray:5 3
  classDef stop fill:#eaeef2,stroke:#59636e,color:#1f2328`);
  });

  it('leaves out the trigger and the end style when there are none', () => {
    const diagram = coverageDiagram({ nodes: graph.nodes, edges: [{ from: 'START', to: 'end' }] }, []);
    expect(diagram).toContain('  start(["Start"])');
    expect(diagram).not.toContain('classDef stop');
  });

  it('marks each element as run by this test, only by other tests, or by no test', () => {
    const diagram = testCoverageDiagram(graph, ['END'], ['end', 'SAVE']);
    expect(diagram).toContain('  e0{"✅ Decision<br/>Is it #quot;big#quot; #lt;yes#gt;?"}:::covered');
    expect(diagram).toContain('  e1{{"❌ Loop<br/>Each"}}:::uncovered');
    expect(diagram).toContain('  e2["🔷 Update Records<br/>Save"]:::other');
    expect(diagram).toContain('  e2 -.->|"Fault"| e0');
    expect(diagram?.split('\n').slice(-4)).toEqual([
      '  classDef covered fill:#dafbe1,stroke:#1a7f37,color:#1f2328',
      '  classDef other fill:#ddf4ff,stroke:#0969da,color:#1f2328',
      '  classDef uncovered fill:#ffebe9,stroke:#cf222e,color:#1f2328,stroke-dasharray:5 3',
      '  classDef stop fill:#eaeef2,stroke:#59636e,color:#1f2328',
    ]);
  });

  it('marks an element this test ran as run by it even when the other list leaves it out', () => {
    expect(testCoverageDiagram(graph, ['Each'], [])).toContain('  e1{{"✅ Loop<br/>Each"}}:::covered');
  });

  it('draws nothing for a Flow without elements or with too many', () => {
    expect(coverageDiagram({ nodes: [], edges: [] }, [])).toBeUndefined();
    expect(coverageDiagram(graph, [], 2)).toBeUndefined();
    expect(coverageDiagram(graph, [], 3)).toContain('flowchart TD');
    expect(testCoverageDiagram({ nodes: [], edges: [] }, [], [])).toBeUndefined();
    expect(testCoverageDiagram(graph, [], [], 2)).toBeUndefined();
  });
});
