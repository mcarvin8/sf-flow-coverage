import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { type DashboardOrg, dashboardHtml } from '../../src/core/dashboard.js';
import { driftFromSource, readSourceFlows } from '../../src/core/drift.js';
import { type LedgerSnapshot, readSnapshots } from '../../src/core/ledger.js';
import { diffLedger } from '../../src/core/ledgerDiff.js';

const LEDGER = resolve('test/fixtures/ledger');
const ORG = '00Dgw000004j566EAA';
const OPTIONS = { threshold: 75, generatedAt: new Date('2026-12-13T06:00:00.000Z'), tool: 'sf-flow-coverage@0.15.0' };

async function fixtureOrg(): Promise<DashboardOrg> {
  const snapshots = await readSnapshots(LEDGER, ORG);
  return { snapshots, diffs: diffLedger(snapshots) };
}

describe('dashboardHtml on a real ledger', () => {
  it('shows the org with its coverage, chart, changes, and Flows', async () => {
    const page = dashboardHtml([await fixtureOrg()], OPTIONS);
    expect(page.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(page).toContain('Generated 2026-12-13 06:00:00 UTC by sf-flow-coverage@0.15.0');
    expect(page).toContain('<section id="org-00Dgw000004j566EAA" class="org">');
    expect(page).toContain('Sandbox or scratch org · 6 snapshot(s)');
    // Latest coverage, below the threshold, down from the previous snapshot.
    expect(page).toContain('<div class="tile-value">66.7%</div>');
    expect(page).toContain('Below 75%');
    expect(page).toContain('▼ 33.3 points</span> since the previous snapshot');
    expect(page).toContain('<div class="tile-value">2 of 3</div>');
    // A step line, the threshold, and times on the axis since every snapshot is on one day.
    expect(page).toMatch(/<path class="line" d="M[\d.]+,[\d.]+ H[\d.]+ V[\d.]+/);
    expect(page).toContain('75% to deploy as active');
    expect(page).toContain('>2026-12-13 01:03</text>');
    expect(page).toContain(
      'aria-label="Org-wide Flow coverage, as Salesforce calculates it, over 6 snapshots, now 66.7%"',
    );
    // Every chart value is also in a table.
    expect(page).toContain('<td>2026-12-13 01:05:00 UTC</td><td>manual</td><td class="num">66.7%</td>');
    expect(page).toContain('Flowcov_Contact_Full lost its coverage');
    // Uncovered Flows first.
    expect(page.indexOf('<code>Flowcov_Contact_Full</code>')).toBeLessThan(
      page.indexOf('<code>Flowcov_Account_Partial</code>'),
    );
    expect(page).not.toContain('Drift from source');
    // One org, so no org navigation.
    expect(page).not.toContain('<nav');
  });

  it('shows drift against source when it was compared', async () => {
    const org = await fixtureOrg();
    const { flows } = await readSourceFlows(resolve('test/fixtures/org-project'));
    org.drift = driftFromSource(org.snapshots[org.snapshots.length - 1], flows, {
      kind: 'source',
      projectDir: '.',
      commit: 'abcdef1234567',
    });
    const page = dashboardHtml([org], OPTIONS);
    expect(page).toContain('Drift from source');
    expect(page).toContain('2 Flow(s)</span>');
    expect(page).toContain('Against commit <code>abcdef1</code>');
    expect(page).toContain('<th>Drift</th>');
    expect(page).toContain('Differs from source');
    expect(page).toContain('Matches source');
  });
});

const snapshot = (overrides: Partial<LedgerSnapshot> = {}): LedgerSnapshot => ({
  schemaVersion: 1,
  takenAt: '2026-12-01T05:00:00.000Z',
  trigger: 'scheduled',
  tool: 'sf-flow-coverage@0.15.0',
  org: { orgId: '00DAAA' },
  summary: { countedFlows: 2, coveredFlows: 2, coveragePercent: 100, screenFlows: 1 },
  flows: [
    {
      flowName: '<script>alert(1)</script>',
      flowVersionId: '301A',
      versionNumber: 1,
      processType: 'AutoLaunchedFlow',
      counted: true,
      covered: true,
      elementsCovered: 1,
      elementsTotal: 1,
    },
    { flowName: 'Intake', flowVersionId: '301B', versionNumber: 2, processType: 'Flow', counted: false },
    { flowName: 'Old_Workflow', flowVersionId: '301C', processType: 'Workflow', counted: false },
  ],
  ...overrides,
});

describe('dashboardHtml', () => {
  it('shows who activated each Flow, from the audit trail', () => {
    const base = snapshot();
    const page = dashboardHtml(
      [
        {
          snapshots: [
            {
              ...base,
              flows: [
                { ...base.flows[0], activatedBy: 'Ada', activatedAt: '2026-12-13T10:00:00.000Z' },
                { ...base.flows[1], activatedAt: '2026-12-12T10:00:00.000Z', activatedByDelegate: 'ops@example.com' },
              ],
            },
          ],
          diffs: [],
        },
      ],
      OPTIONS,
    );
    expect(page).toContain('<th>Activated</th>');
    expect(page).toContain('<td>Ada, 2026-12-13</td>');
    expect(page).toContain('<td>(ops@example.com logged in as them), 2026-12-12</td>');
  });

  it('escapes everything that comes from the ledger', () => {
    const page = dashboardHtml([{ snapshots: [snapshot()], diffs: [] }], OPTIONS);
    expect(page).not.toContain('<script>alert(1)</script>');
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('handles one snapshot, several orgs, other statuses, and an empty ledger', () => {
    const many = dashboardHtml(
      [
        { snapshots: [snapshot()], diffs: [] },
        {
          snapshots: [
            snapshot({
              org: { orgId: '00DBBB', isSandbox: false },
              summary: { countedFlows: 5, coveredFlows: 4, coveragePercent: 80, screenFlows: 0 },
            }),
            snapshot({
              takenAt: '2026-12-05T05:00:00.000Z',
              org: { orgId: '00DBBB', isSandbox: false },
              git: { commit: 'f'.repeat(40) },
              summary: { countedFlows: 5, coveredFlows: 4, coveragePercent: 80, screenFlows: 0 },
            }),
          ],
          diffs: [],
          drift: {
            orgId: '00DBBB',
            takenAt: '2026-12-05T05:00:00.000Z',
            against: { kind: 'source', projectDir: '.' },
            drifted: false,
            counts: {
              matches: 0,
              differs: 0,
              'only-in-org': 0,
              'only-in-source': 0,
              'only-in-other-org': 0,
              unknown: 1,
            },
            flows: [
              { flowName: 'Intake', status: 'unknown' },
              { flowName: 'Old_Workflow', status: 'only-in-org' },
            ],
            warnings: [],
          },
        },
        { snapshots: [], diffs: [] },
      ],
      OPTIONS,
    );
    expect(many).toContain('2 org(s) in the ledger');
    expect(many).toContain('<nav aria-label="Orgs">');
    expect(many).toContain('<a href="#org-00DBBB"><code>00DBBB</code> · 80%</a>');
    expect(many).toContain('Production · 2 snapshot(s)');
    expect(many).toContain('At or above 75%');
    expect(many).toContain('No change since the previous snapshot');
    expect(many).toContain('Screen Flow');
    expect(many).toContain("Doesn't count");
    expect(many).toContain('Not compared');
    expect(many).toContain('No source file');
    expect(many).toContain('No changes between snapshots yet.');
    // Snapshots on different days: dates on the axis.
    expect(many).toContain('>2026-12-05</text>');
    // A single snapshot is drawn at the middle of the chart, with no second axis label.
    expect(many).toMatch(/<path class="line" d="M374\.0,/);
    expect(many).toContain('Drift from source</div><div class="tile-value"><span class="status status-good">');

    const rising = dashboardHtml(
      [
        {
          snapshots: [
            snapshot({ summary: { countedFlows: 2, coveredFlows: 1, coveragePercent: 50, screenFlows: 0 } }),
            snapshot({ takenAt: '2026-12-02T05:00:00.000Z' }),
          ],
          diffs: [],
        },
      ],
      OPTIONS,
    );
    expect(rising).toContain('<span class="up">▲ 50 points</span>');

    const inactive = dashboardHtml(
      [
        {
          snapshots: [
            snapshot({
              summary: {
                countedFlows: 2,
                coveredFlows: 1,
                coveragePercent: 50,
                coveredInactiveVersions: 2,
                screenFlows: 0,
              },
            }),
          ],
          diffs: [],
        },
      ],
      OPTIONS,
    );
    expect(inactive).toContain('<div class="tile-value">75%</div>');
    expect(inactive).toContain('<div class="tile-value">3 of 4</div>');
    expect(inactive).toContain('Including 2 latest inactive version(s) with a test, which Salesforce counts');
    expect(inactive).toContain('At or above 75%');

    expect(dashboardHtml([], OPTIONS)).toContain('The ledger has no snapshots yet.');
  });
});
