import { describe, expect, it } from 'vitest';

import { dashboardHtml } from '../../src/core/dashboard.js';
import { historyLines } from '../../src/core/history.js';
import { buildSnapshot, type LedgerSnapshot, salesforceCoveragePercent } from '../../src/core/ledger.js';
import { diffLedger } from '../../src/core/ledgerDiff.js';
import { buildReadinessReport } from '../../src/core/readiness.js';
import type { CoverageSource, FlowCoverage } from '../../src/core/types.js';
import { coverage } from '../helpers.js';

/**
 * Every org-wide Flow coverage percentage the plugin shows must be the one Salesforce checks for
 * "Deploy processes and flows as active": (covered active + covered latest inactive versions) /
 * (counted active + covered latest inactive versions), 100 when nothing is counted. Element
 * coverage is reported separately and never counts. This test fails if any report drifts from it.
 */
const ORG = { orgId: '00D000000000001AAA', username: 'admin@example.com' };
const OPTIONS = { threshold: 75, generatedAt: new Date('2026-12-13T06:00:00.000Z'), tool: 'sf-flow-coverage@test' };

const source = (flows: FlowCoverage[], coveredInactiveVersions: number): CoverageSource => ({
  listActiveCountedFlows: async () => flows,
  getFlowCoverage: async (names) => flows.filter((f) => names.includes(f.flowName)),
  countCoveredInactiveVersions: async () => coveredInactiveVersions,
});

const CASES: Array<{ name: string; flows: FlowCoverage[]; inactive: number; expected: number }> = [
  {
    name: 'active Flows only',
    flows: [coverage('A'), coverage('B', { covered: false }), coverage('C', { covered: false })],
    inactive: 0,
    expected: 33.3,
  },
  {
    // Partial element coverage doesn't lower the percentage: a Flow counts once any test runs it.
    name: 'covered latest inactive versions, and partly covered elements',
    flows: [
      coverage('A', { elementsCovered: 1, elementsTotal: 9, elementCoveragePercent: 11.1 }),
      coverage('B', { covered: false }),
      coverage('C', { covered: false }),
    ],
    inactive: 2,
    expected: 60,
  },
  { name: 'nothing counted', flows: [], inactive: 0, expected: 100 },
  { name: 'only covered inactive versions', flows: [], inactive: 1, expected: 100 },
];

describe('coverage percentage matches Salesforce in every report', () => {
  for (const { name, flows, inactive, expected } of CASES) {
    it(name, async () => {
      const readiness = await buildReadinessReport({ source: source(flows, inactive) });
      const snapshot = await buildSnapshot({ source: source(flows, inactive), org: ORG, tool: 't' });

      expect(readiness.salesforceCoveragePercent).toBe(expected);
      expect(salesforceCoveragePercent(snapshot.summary)).toBe(expected);

      // An earlier snapshot at 0%, so history and the dashboard show a change to the percentage.
      const before: LedgerSnapshot = {
        ...snapshot,
        takenAt: '2026-12-12T00:00:00.000Z',
        summary: { countedFlows: 1, coveredFlows: 0, coveragePercent: 0, screenFlows: 0 },
      };
      const diffs = diffLedger([before, snapshot]);
      expect(diffs[0].events).toContainEqual({ kind: 'coverage-percent-changed', from: 0, to: expected });
      expect(historyLines([before, snapshot], diffs)[0]).toContain(`went from 0% to ${expected}%`);
      expect(dashboardHtml([{ snapshots: [before, snapshot], diffs }], OPTIONS)).toContain(
        `<div class="tile-value">${expected}%</div>`,
      );
    });
  }
});
