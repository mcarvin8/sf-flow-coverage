import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import {
  buildSnapshot,
  fingerprintHashFromXml,
  LEDGER_SCHEMA_VERSION,
  type LedgerSnapshot,
  SNAPSHOT_TRIGGERS,
  salesforceCoveragePercent,
} from '../../src/core/ledger.js';
import { coverage, fakeSource } from '../helpers.js';

/** The published contract for ledger files, which other tools read and write against. */
const schema = JSON.parse(readFileSync(resolve('schemas/flow-ledger-snapshot.v1.json'), 'utf8'));
const validate = new Ajv({ allErrors: true, strict: true }).compile(schema);

const errors = (snapshot: unknown): string[] =>
  validate(snapshot) ? [] : (validate.errors ?? []).map((e) => `${e.instancePath} ${e.message}`);

describe('ledger snapshot schema', () => {
  it('matches the version and triggers the code writes', () => {
    expect(schema.properties.schemaVersion.const).toBe(LEDGER_SCHEMA_VERSION);
    expect(schema.properties.trigger.enum).toEqual([...SNAPSHOT_TRIGGERS]);
  });

  it('accepts every snapshot sf-flow-coverage wrote to the fixture ledger', () => {
    const dir = resolve('test/fixtures/ledger/00Dgw000004j566EAA');
    const files = readdirSync(dir);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect([file, errors(JSON.parse(readFileSync(join(dir, file), 'utf8')))]).toEqual([file, []]);
    }
  });

  it('accepts a snapshot with every optional field, including a screen Flow', async () => {
    const snapshot = await buildSnapshot({
      source: {
        ...fakeSource([coverage('Covered', { coveredElementNames: ['a'] }), coverage('Uncovered', { covered: false })]),
        listActiveScreenFlows: async () => [
          { flowName: 'Intake', flowVersionId: '301000000000INTAKE', versionNumber: 2 },
        ],
        countCoveredInactiveVersions: async () => 0,
        getFlowFingerprint: async () => ({ filters: [], elements: ['assignments:A'] }),
      },
      org: {
        orgId: '00D000000000001AAA',
        username: 'a@b.c',
        instanceUrl: 'https://x.my.salesforce.com',
        isSandbox: true,
      },
      tool: 'sf-flow-coverage@0.15.0',
      gitCommit: 'a'.repeat(40),
      trigger: 'ci',
      fingerprints: true,
      versionAudit: async (ids) =>
        new Map(
          ids.map((id) => [
            id.slice(0, 15),
            { lastModifiedDate: '2026-12-13T00:42:36.000+0000', lastModifiedBy: 'Ada' },
          ]),
        ),
      activations: new Map([
        [
          'Covered#1',
          { activatedAt: '2026-12-13T00:42:37.000Z', activatedBy: 'Ada', activatedByDelegate: 'ops@example.com' },
        ],
      ]),
    });
    expect(snapshot.flows.find((f) => f.flowName === 'Covered')).toMatchObject({ activatedBy: 'Ada' });
    expect(errors(snapshot)).toEqual([]);
    // Readers must ignore properties they don't know.
    expect(errors({ ...snapshot, addedLater: true })).toEqual([]);
  });

  it('rejects files a version-1 reader could misread', () => {
    const valid = JSON.parse(
      readFileSync(resolve('test/fixtures/ledger/00Dgw000004j566EAA/2026-12-13T01-03-12Z.json'), 'utf8'),
    ) as LedgerSnapshot;
    expect(errors({ ...valid, schemaVersion: 2 })).toEqual(['/schemaVersion must be equal to constant']);
    expect(errors({ ...valid, trigger: 'deploy' })).toEqual(['/trigger must be equal to one of the allowed values']);
    expect(errors({ ...valid, takenAt: '2026-12-13 01:03' })).toEqual([
      '/takenAt must match pattern "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]+)?Z$"',
    ]);
    const { flows: _, ...noFlows } = valid;
    expect(errors(noFlows)).toEqual([" must have required property 'flows'"]);
    expect(errors({ ...valid, flows: [{ flowName: 'X' }] })).toContain(
      "/flows/0 must have required property 'counted'",
    );
  });
});

describe('fingerprintHashFromXml', () => {
  it("hashes a source file the same as the org's copy of it", () => {
    // The fixture ledger's first snapshot was taken right after test/fixtures/org-project was deployed.
    const first = JSON.parse(
      readFileSync(resolve('test/fixtures/ledger/00Dgw000004j566EAA/2026-12-13T01-03-12Z.json'), 'utf8'),
    ) as LedgerSnapshot;
    const flows = resolve('test/fixtures/org-project/force-app/main/default/flows');
    for (const flow of first.flows) {
      const xml = readFileSync(join(flows, `${flow.flowName}.flow-meta.xml`), 'utf8');
      expect([flow.flowName, fingerprintHashFromXml(xml)]).toEqual([flow.flowName, flow.fingerprintHash]);
    }
    expect(() => fingerprintHashFromXml('<NotAFlow/>')).toThrow(/Not a Flow metadata file/);
  });
});

describe('salesforceCoveragePercent', () => {
  it('counts covered inactive versions on both sides, as Salesforce and readiness do', () => {
    const summary = { countedFlows: 4, coveredFlows: 2, coveragePercent: 50, screenFlows: 0 };
    expect(salesforceCoveragePercent(summary)).toBe(50);
    expect(salesforceCoveragePercent({ ...summary, coveredInactiveVersions: 2 })).toBe(66.7);
    // Nothing to cover: nothing blocks deploy-as-active, as readiness reports it.
    expect(salesforceCoveragePercent({ countedFlows: 0, coveredFlows: 0 })).toBe(100);
  });
});
