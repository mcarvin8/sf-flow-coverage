import { describe, expect, it } from 'vitest';

import { activationKey, parseActivation, readFlowActivations } from '../../src/core/activations.js';
import { buildSnapshot } from '../../src/core/ledger.js';
import { coverage, fakeSource } from '../helpers.js';

describe('parseActivation', () => {
  it('reads the Flow and version from activation rows, and ignores other rows', () => {
    expect(
      parseActivation(
        'Activated flow version #2 "Flowcov Case Untested" for flow with Unique Name "Flowcov_Case_Untested"',
      ),
    ).toEqual({ uniqueName: 'Flowcov_Case_Untested', versionNumber: 2 });
    // A new Flow created active: version 1.
    expect(
      parseActivation('Activated flow with Name "Flowcov Lead Untested" and Unique Name "Flowcov_Lead_Untested"'),
    ).toEqual({ uniqueName: 'Flowcov_Lead_Untested', versionNumber: 1 });
    // Labels can contain quotes.
    expect(parseActivation('Activated flow version #12 "Say "hi"" for flow with Unique Name "Say_Hi"')).toEqual({
      uniqueName: 'Say_Hi',
      versionNumber: 12,
    });
    expect(
      parseActivation(
        'Deactivated flow version #1 "Flowcov Case Untested" for flow with Unique Name "Flowcov_Case_Untested"',
      ),
    ).toBeUndefined();
    expect(parseActivation('Created flow version #2 "X" for flow with Unique Name "X"')).toBeUndefined();
  });
});

describe('readFlowActivations', () => {
  it('keeps the latest activation of each version, with who did it', async () => {
    const queries: string[] = [];
    const activations = await readFlowActivations(async <T>(soql: string) => {
      queries.push(soql);
      return [
        {
          Display: 'Activated flow version #2 "Case" for flow with Unique Name "Case_Flow"',
          CreatedDate: '2026-12-13T01:52:15.000+0000',
          CreatedBy: { Name: 'Flowcov CI' },
        },
        {
          Display: 'Activated flow with Name "Lead" and Unique Name "Lead_Flow"',
          CreatedDate: '2026-12-13T01:52:17.000+0000',
          CreatedBy: { Name: 'Ada Admin' },
          DelegateUser: 'support@example.com',
        },
        // Reactivated later: the later row wins.
        {
          Display: 'Activated flow version #2 "Case" for flow with Unique Name "Case_Flow"',
          CreatedDate: '2026-12-14T09:00:00.000+0000',
          CreatedBy: { Name: 'Ada Admin' },
        },
        { Display: 'Activated flow version #3 "Case" for flow with Unique Name "Case_Flow"', CreatedDate: null },
        { Display: null, CreatedDate: '2026-12-14T09:00:00.000+0000' },
        { Display: 'Changed something else', CreatedDate: '2026-12-14T09:00:00.000+0000' },
      ] as unknown as T[];
    });
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain(
      "FROM SetupAuditTrail WHERE Action IN ('activatedinteractiondefversion', 'activatedinteractiondefinition')",
    );
    expect(Object.fromEntries(activations)).toEqual({
      'Case_Flow#2': { activatedAt: '2026-12-14T09:00:00.000Z', activatedBy: 'Ada Admin' },
      'Lead_Flow#1': {
        activatedAt: '2026-12-13T01:52:17.000Z',
        activatedBy: 'Ada Admin',
        activatedByDelegate: 'support@example.com',
      },
    });
  });

  it('throws when the audit trail cannot be read', async () => {
    await expect(
      readFlowActivations(async () => {
        throw new Error('sObject type SetupAuditTrail is not supported');
      }),
    ).rejects.toThrow('SetupAuditTrail');
  });
});

describe('buildSnapshot with activations', () => {
  it('records who activated the active version of each Flow, namespaced or not', async () => {
    const activations = new Map([
      [activationKey('Case_Flow', 2), { activatedAt: '2026-12-13T01:52:15.000Z', activatedBy: 'Flowcov CI' }],
      [activationKey('Packaged', 1), { activatedAt: '2026-12-01T00:00:00.000Z', activatedBy: 'Ada Admin' }],
      // An older version's activation doesn't belong to the active version.
      [activationKey('Old_Flow', 1), { activatedAt: '2026-11-01T00:00:00.000Z', activatedBy: 'Ada Admin' }],
    ]);
    const snapshot = await buildSnapshot({
      source: fakeSource([
        coverage('Case_Flow', { versionNumber: 2 }),
        coverage('acme__Packaged', { versionNumber: 1 }),
        coverage('Old_Flow', { versionNumber: 2 }),
        coverage('No_Version', { versionNumber: undefined }),
      ]),
      org: { orgId: '00D000000000001AAA' },
      tool: 't',
      activations,
    });
    expect(snapshot.flows.map((f) => [f.flowName, f.activatedBy, f.activatedAt, f.activatedByDelegate])).toEqual([
      ['acme__Packaged', 'Ada Admin', '2026-12-01T00:00:00.000Z', undefined],
      ['Case_Flow', 'Flowcov CI', '2026-12-13T01:52:15.000Z', undefined],
      ['No_Version', undefined, undefined, undefined],
      ['Old_Flow', undefined, undefined, undefined],
    ]);
  });
});
