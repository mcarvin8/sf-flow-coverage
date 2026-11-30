import { describe, expect, it } from 'vitest';

import {
  calleesFromMetadata,
  describeApexClasses,
  describeSubflows,
  screenFlowCallees,
  untestedSubflows,
} from '../../src/core/flowCallees.js';
import type { CoverageSource, FlowCallees } from '../../src/core/types.js';
import { coverage, fakeSource } from '../helpers.js';

describe('calleesFromMetadata', () => {
  it('reads subflows, invocable Apex, and logic elements', () => {
    expect(
      calleesFromMetadata({
        subflows: [
          { name: 'Call_B', flowName: 'B_Sub' },
          { name: 'Call_A', flowName: 'A_Sub' },
          { name: 'Again', flowName: 'A_Sub' },
        ],
        actionCalls: [
          { name: 'Run', actionType: 'apex', actionName: 'ns__Invocable' },
          { name: 'Email', actionType: 'emailSimple', actionName: 'emailSimple' },
          { name: 'Blank', actionType: 'apex' },
        ],
        apexPluginCalls: { name: 'Legacy', apexClass: 'OldPlugin' },
        recordLookups: [{ name: 'Get_Account' }],
        recordCreates: [{ name: 'Make_Case' }],
        recordUpdates: [{ name: 'Save' }],
        recordDeletes: [{ name: 'Remove' }],
        decisions: [{ name: 'Is_New' }],
        assignments: [{ name: 'Set_Name' }, { label: 'no name' }],
        screens: [{ name: 'Welcome' }],
      }),
    ).toEqual({
      subflows: ['A_Sub', 'B_Sub'],
      apexClasses: ['ns__Invocable', 'OldPlugin'],
      logic: [
        { name: 'Get_Account', type: 'recordLookup' },
        { name: 'Make_Case', type: 'recordCreate' },
        { name: 'Save', type: 'recordUpdate' },
        { name: 'Remove', type: 'recordDelete' },
        { name: 'Is_New', type: 'decision' },
        { name: 'Set_Name', type: 'assignment' },
      ],
    });
  });

  it('reads nothing from empty or missing metadata', () => {
    const none = { subflows: [], apexClasses: [], logic: [] };
    expect(calleesFromMetadata(undefined)).toEqual(none);
    expect(calleesFromMetadata([])).toEqual(none);
  });
});

describe('screenFlowCallees', () => {
  const callees: Record<string, FlowCallees> = {
    v1: { subflows: ['Tested', 'Untested', 'Screen_Sub', 'Gone'], apexClasses: ['Covered', 'Bare'], logic: [] },
    v2: { subflows: [], apexClasses: [], logic: [{ name: 'Get', type: 'recordLookup' }] },
  };
  const source = (overrides: Partial<CoverageSource> = {}): CoverageSource => ({
    ...fakeSource([
      coverage('Tested'),
      coverage('Untested', { covered: false }),
      coverage('Screen_Sub', { processType: 'Flow', covered: false }),
    ]),
    getFlowCallees: async (id) => callees[id],
    getApexClassCoverage: async (names) => new Map(names.filter((n) => n === 'Covered').map((n) => [n, 85.5])),
    ...overrides,
  });

  it('gives each callee its coverage, and leaves out versions it cannot read', async () => {
    const result = await screenFlowCallees(source(), ['v1', 'v2', 'unreadable']);
    expect([...result.keys()]).toEqual(['v1', 'v2']);
    expect(result.get('v1')).toEqual({
      subflows: [
        { flowName: 'Tested', status: 'covered' },
        { flowName: 'Untested', status: 'uncovered' },
        { flowName: 'Screen_Sub', status: 'screenFlow' },
        { flowName: 'Gone', status: 'notFound' },
      ],
      apexClasses: [{ className: 'Covered', coveragePercent: 85.5 }, { className: 'Bare' }],
      logic: [],
    });
    expect(result.get('v2')?.logic).toEqual([{ name: 'Get', type: 'recordLookup' }]);
  });

  it('reads nothing without a way to read content, and no Apex coverage without a way to read it', async () => {
    expect(await screenFlowCallees(source({ getFlowCallees: undefined }), ['v1'])).toEqual(new Map());
    expect(await screenFlowCallees(source(), [])).toEqual(new Map());
    const withoutApex = await screenFlowCallees(source({ getApexClassCoverage: undefined }), ['v1']);
    expect(withoutApex.get('v1')?.apexClasses.map((c) => c.coveragePercent)).toEqual([undefined, undefined]);
  });
});

describe('describing callees', () => {
  it('names each subflow with its status and each class with its coverage', () => {
    expect(
      describeSubflows([
        { flowName: 'A', status: 'covered' },
        { flowName: 'B', status: 'uncovered' },
        { flowName: 'C', status: 'screenFlow' },
        { flowName: 'D', status: 'notFound' },
      ]),
    ).toBe('A (tested), B (no test), C (screen Flow), D (not in the org)');
    expect(describeApexClasses([{ className: 'X', coveragePercent: 90 }, { className: 'Y' }])).toBe(
      'X (90%), Y (no coverage)',
    );
  });

  it('lists only the subflows a test could cover but none does', () => {
    expect(untestedSubflows(undefined)).toEqual([]);
    expect(
      untestedSubflows({
        subflows: [
          { flowName: 'A', status: 'uncovered' },
          { flowName: 'B', status: 'screenFlow' },
          { flowName: 'C', status: 'covered' },
        ],
        apexClasses: [],
        logic: [],
      }),
    ).toEqual(['A']);
  });
});
