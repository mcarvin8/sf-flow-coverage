import { describe, expect, it } from 'vitest';

import { coverageDiagram, diagramGraphFromMetadata, type FlowDiagramGraph } from '../../src/core/coverageDiagram.js';

const to = (targetReference: string) => ({ targetReference });

describe('diagramGraphFromMetadata', () => {
  it('reads each element and the connectors between them, with their labels', () => {
    const graph = diagramGraphFromMetadata({
      start: {
        connector: to('Get'),
        scheduledPaths: [{ name: 'Later', label: 'One day later', connector: to('Wait_1') }, { name: 'Nowhere' }],
      },
      recordLookups: [{ name: 'Get', label: 'Get Items', connector: to('Check'), faultConnector: to('Log') }],
      decisions: [
        {
          name: 'Check',
          label: 'Any items?',
          rules: [
            { name: 'Yes', label: 'Has items', connector: to('Each') },
            { name: 'Unlabeled', connector: to('Log') },
          ],
          defaultConnector: to('END_ELEMENT_1'),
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
      { from: 'Check', to: 'Log', label: 'Unlabeled' },
      { from: 'Each', to: 'Log', label: 'For each item' },
      { from: 'Each', to: 'Save', label: 'After last item' },
      { from: 'Get', to: 'Check' },
      { from: 'Get', to: 'Log', label: 'Fault', fault: true },
      { from: 'Wait_1', to: 'Save', label: 'Ready' },
      { from: 'Wait_1', to: 'Save', label: 'Timed out' },
      { from: 'START', to: 'Get' },
      { from: 'START', to: 'Wait_1', label: 'One day later' },
    ]);
  });

  it('reads one-entry lists given as objects, and older Flows that name their first element', () => {
    const graph = diagramGraphFromMetadata({
      startElementReference: 'Only',
      assignments: { name: 'Only', label: 'Only one' },
    });
    expect(graph).toEqual({
      nodes: [{ name: 'Only', label: 'Only one', type: 'Assignment' }],
      edges: [{ from: 'START', to: 'Only' }],
    });
    expect(diagramGraphFromMetadata(undefined)).toEqual({ nodes: [], edges: [] });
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
      { from: 'Each', to: 'Save' },
      { from: 'Save', to: 'end', label: 'Fault', fault: true },
    ],
  };

  it('marks each element as run by a test or not, by icon and by color', () => {
    expect(coverageDiagram(graph, ['END', 'save'])).toBe(`flowchart TD
  start(["Start"])
  e0{"✅ Decision<br/>Is it #quot;big#quot; #lt;yes#gt;?"}:::covered
  e1{{"❌ Loop<br/>Each"}}:::uncovered
  e2["✅ Update Records<br/>Save"]:::covered
  start --> e0
  e0 -->|"Yes #quot;really#quot;"| e1
  e1 --> e2
  e2 -.->|"Fault"| e0
  classDef covered fill:#dafbe1,stroke:#1a7f37,color:#1f2328
  classDef uncovered fill:#ffebe9,stroke:#cf222e,color:#1f2328,stroke-dasharray:5 3`);
  });

  it('draws nothing for a Flow without elements or with too many', () => {
    expect(coverageDiagram({ nodes: [], edges: [] }, [])).toBeUndefined();
    expect(coverageDiagram(graph, [], 2)).toBeUndefined();
    expect(coverageDiagram(graph, [], 3)).toContain('flowchart TD');
  });
});
