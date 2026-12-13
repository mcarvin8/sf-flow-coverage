import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { activationKey, type FlowActivations } from './activations.js';
import { type FlowFingerprint, fingerprintFromXml } from './flowFingerprint.js';
import { isCountedProcessType, SCREEN_FLOW_PROCESS_TYPE, splitFlowName } from './flowTypes.js';
import type { CoverageSource, FlowTestRef, ToolingQuery } from './types.js';

/**
 * Version of the snapshot file format. Bump it when a change would stop older readers from
 * reading newer files (renamed or removed fields, changed meanings); adding fields doesn't need it.
 */
export const LEDGER_SCHEMA_VERSION = 1;

/** What started a snapshot, so reports can tell a deploy's snapshot from a nightly one. */
export const SNAPSHOT_TRIGGERS = ['manual', 'ci', 'scheduled'] as const;
export type SnapshotTrigger = (typeof SNAPSHOT_TRIGGERS)[number];

/** One active Flow version as a snapshot saw it. */
export type LedgerFlow = {
  /** Flow API name, prefixed with `namespace__` for managed Flows. */
  flowName: string;
  flowVersionId: string;
  versionNumber?: number;
  processType: string;
  /** True when the Flow counts toward the deploy-as-active coverage requirement. */
  counted: boolean;
  /** Whether an Apex test ran this version. Undefined for screen Flows, which no Apex test can run. */
  covered?: boolean;
  /**
   * Element counts, only for covered versions: Salesforce counts a version's elements only once a
   * test runs it, so an uncovered Flow has none rather than zeros.
   */
  elementsCovered?: number;
  elementsTotal?: number;
  elementCoveragePercent?: number;
  tests?: FlowTestRef[];
  /** Lowercased names of the elements any test ran, when the org reports them. */
  coveredElementNames?: string[];
  /** When this version was last saved, as the org reports it. */
  lastModifiedDate?: string;
  /** Who last saved this version: a user name when the org returns it, else a user ID. */
  lastModifiedBy?: string;
  /**
   * When this version was last activated, from the org's Setup Audit Trail. Undefined when the
   * audit trail wasn't read or no longer has it (Salesforce keeps 180 days).
   */
  activatedAt?: string;
  /** Who last activated this version: the user's name when the snapshot was taken. */
  activatedBy?: string;
  /** Username of the person logged in as `activatedBy` ("login as") when they activated it. */
  activatedByDelegate?: string;
  /**
   * SHA-256 of the version's content fingerprint, the same for the org's copy and the source
   * file when they match. Undefined when the content wasn't read.
   */
  fingerprintHash?: string;
};

/** Org-wide counts at the time of the snapshot. */
export type LedgerSummary = {
  /** Active Flows that count toward the deploy-as-active requirement. */
  countedFlows: number;
  /** Counted Flows an Apex test runs. */
  coveredFlows: number;
  /** coveredFlows / countedFlows, 0-100, one decimal place. */
  coveragePercent: number;
  /** Latest inactive versions with a test, which Salesforce also counts. Undefined when unknown. */
  coveredInactiveVersions?: number;
  /** Active screen Flows, which no Apex test can cover. */
  screenFlows: number;
};

/** Everything one run saw in one org. Snapshots are append-only: reports compare them over time. */
export type LedgerSnapshot = {
  schemaVersion: typeof LEDGER_SCHEMA_VERSION;
  /** ISO 8601 time the snapshot was taken, in UTC. */
  takenAt: string;
  trigger: SnapshotTrigger;
  /** `sf-flow-coverage@<version>` that wrote the file. */
  tool: string;
  org: {
    orgId: string;
    username?: string;
    instanceUrl?: string;
    isSandbox?: boolean;
  };
  /** The commit checked out where the snapshot ran, such as the commit a CI job just deployed. */
  git?: { commit: string };
  summary: LedgerSummary;
  /** Sorted by Flow name, so successive snapshots diff cleanly in git. */
  flows: LedgerFlow[];
};

/** When and by whom each Flow version was last saved, keyed by the 15-character version ID. */
export type FlowVersionAudit = Map<string, { lastModifiedDate?: string; lastModifiedBy?: string }>;

export type SnapshotOptions = {
  source: CoverageSource;
  org: LedgerSnapshot['org'];
  trigger?: SnapshotTrigger;
  tool: string;
  gitCommit?: string;
  /** Reads last-modified details for Flow versions. Left out, snapshots have none. */
  versionAudit?: (flowVersionIds: string[]) => Promise<FlowVersionAudit>;
  /** Read each version's content to record its fingerprint hash: one Tooling API query per Flow. */
  fingerprints?: boolean;
  /** Who activated each Flow version and when, from `readFlowActivations`. Left out, snapshots have none. */
  activations?: FlowActivations;
  now?: Date;
};

/** JSON with object keys sorted at every level, so equal values always produce equal text. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Hashes a Flow fingerprint. Fingerprints are built the same way from source XML and from the
 * org's metadata, so a source file and the org version it was deployed as hash the same.
 */
export function fingerprintHash(fingerprint: FlowFingerprint): string {
  return createHash('sha256').update(stableStringify(fingerprint)).digest('hex');
}

/**
 * The content hash of a source `.flow-meta.xml` file: equal to a snapshot's `fingerprintHash` when
 * the org runs that file. Throws when the content is not a Flow.
 */
export function fingerprintHashFromXml(xml: string): string {
  return fingerprintHash(fingerprintFromXml(xml));
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

/**
 * Coverage as Salesforce calculates it for deploy-as-active, 0-100, one decimal place: covered
 * active Flows plus latest inactive versions with a test, over counted active Flows plus those
 * inactive versions. 100 when there is nothing to cover, as `readiness` reports it. Snapshots
 * without `coveredInactiveVersions` count none.
 */
export function salesforceCoveragePercent(
  summary: Pick<LedgerSummary, 'countedFlows' | 'coveredFlows' | 'coveredInactiveVersions'>,
): number {
  const inactive = summary.coveredInactiveVersions ?? 0;
  const counted = summary.countedFlows + inactive;
  return counted === 0 ? 100 : round1(((summary.coveredFlows + inactive) / counted) * 100);
}

/** Reads the org's active Flows, their coverage, and (optionally) their content hashes into one snapshot. */
export async function buildSnapshot(options: SnapshotOptions): Promise<LedgerSnapshot> {
  const { source } = options;
  const counted = await source.listActiveCountedFlows();
  const screenFlows = (await source.listActiveScreenFlows?.()) ?? [];
  const coveredInactiveVersions = await source.countCoveredInactiveVersions?.();

  const flows: LedgerFlow[] = [
    ...counted.map(
      (flow): LedgerFlow => ({
        flowName: flow.flowName,
        flowVersionId: flow.flowVersionId,
        versionNumber: flow.versionNumber,
        processType: flow.processType,
        counted: isCountedProcessType(flow.processType),
        covered: flow.covered,
        // Salesforce counts a version's elements only once a test runs it, so an uncovered Flow's
        // zeros would read as "no elements": leave the element fields out instead.
        ...(flow.covered
          ? {
              elementsCovered: flow.elementsCovered,
              elementsTotal: flow.elementsTotal,
              elementCoveragePercent: flow.elementCoveragePercent,
              coveredElementNames: flow.coveredElementNames,
            }
          : {}),
        tests: [...flow.tests].sort(
          (a, b) => a.className.localeCompare(b.className) || a.methodName.localeCompare(b.methodName),
        ),
      }),
    ),
    ...screenFlows.map(
      (flow): LedgerFlow => ({
        flowName: flow.flowName,
        flowVersionId: flow.flowVersionId,
        versionNumber: flow.versionNumber,
        processType: SCREEN_FLOW_PROCESS_TYPE,
        counted: false,
      }),
    ),
  ].sort((a, b) => a.flowName.localeCompare(b.flowName));

  if (options.versionAudit && flows.length > 0) {
    const audit = await options.versionAudit(flows.map((f) => f.flowVersionId));
    for (const flow of flows) {
      const entry = audit.get(flow.flowVersionId.slice(0, 15));
      flow.lastModifiedDate = entry?.lastModifiedDate;
      flow.lastModifiedBy = entry?.lastModifiedBy;
    }
  }

  if (options.activations) {
    for (const flow of flows) {
      if (flow.versionNumber === undefined) continue;
      // The audit trail names a Flow by its unique name, without a namespace.
      const activation = options.activations.get(
        activationKey(splitFlowName(flow.flowName).developerName, flow.versionNumber),
      );
      if (activation) Object.assign(flow, activation);
    }
  }

  if (options.fingerprints && source.getFlowFingerprint) {
    for (const flow of flows) {
      // Sequential on purpose: one query per Flow keeps API usage predictable on large orgs.
      const fingerprint = await source.getFlowFingerprint(flow.flowVersionId);
      if (fingerprint) flow.fingerprintHash = fingerprintHash(fingerprint);
    }
  }

  const countedFlows = flows.filter((f) => f.counted);
  const coveredFlows = countedFlows.filter((f) => f.covered).length;
  return {
    schemaVersion: LEDGER_SCHEMA_VERSION,
    takenAt: (options.now ?? new Date()).toISOString(),
    trigger: options.trigger ?? 'manual',
    tool: options.tool,
    org: options.org,
    ...(options.gitCommit ? { git: { commit: options.gitCommit } } : {}),
    summary: {
      countedFlows: countedFlows.length,
      coveredFlows,
      coveragePercent: countedFlows.length > 0 ? round1((coveredFlows / countedFlows.length) * 100) : 0,
      coveredInactiveVersions,
      screenFlows: screenFlows.length,
    },
    flows,
  };
}

/**
 * Where a snapshot goes in the ledger: `<org ID>/<time>.json`. Colons are left out of the time
 * so the name works on Windows, and names sort in time order.
 */
export function snapshotPath(snapshot: LedgerSnapshot): string {
  const stamp = snapshot.takenAt.replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');
  return join(snapshot.org.orgId, `${stamp}.json`);
}

/** Writes the snapshot under `ledgerDir` and returns the file's path. */
export async function writeSnapshot(ledgerDir: string, snapshot: LedgerSnapshot): Promise<string> {
  const file = join(ledgerDir, snapshotPath(snapshot));
  await mkdir(join(ledgerDir, snapshot.org.orgId), { recursive: true });
  await writeFile(file, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: 'wx' });
  return file;
}

/** The org IDs the ledger has snapshots for: its folders, sorted. */
export async function ledgerOrgIds(ledgerDir: string): Promise<string[]> {
  const entries = await readdir(ledgerDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/**
 * Reads one org's snapshots from the ledger, oldest first. Throws on a snapshot written with a
 * newer schema version than this reader understands, rather than misread it.
 */
export async function readSnapshots(ledgerDir: string, orgId: string): Promise<LedgerSnapshot[]> {
  const dir = join(ledgerDir, orgId);
  const names = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();
  const snapshots: LedgerSnapshot[] = [];
  for (const name of names) {
    const snapshot = JSON.parse(await readFile(join(dir, name), 'utf8')) as LedgerSnapshot;
    if (typeof snapshot.schemaVersion !== 'number' || snapshot.schemaVersion > LEDGER_SCHEMA_VERSION) {
      throw new Error(
        `${join(dir, name)} has schema version ${String(snapshot.schemaVersion)}, but this version of sf-flow-coverage reads up to ${LEDGER_SCHEMA_VERSION}. Update sf-flow-coverage.`,
      );
    }
    snapshots.push(snapshot);
  }
  return snapshots.sort((a, b) => a.takenAt.localeCompare(b.takenAt));
}

type FlowAuditRecord = {
  Id: string;
  LastModifiedDate?: string | null;
  LastModifiedById?: string | null;
  LastModifiedBy?: { Name?: string | null } | null;
};

const AUDIT_CHUNK = 200;

/**
 * Reads when and by whom Flow versions were last saved. Asks for the user's name first and
 * falls back to the user ID if the org rejects the relationship query. Versions it can't read
 * are left out.
 */
export function flowVersionAudit(query: ToolingQuery): (flowVersionIds: string[]) => Promise<FlowVersionAudit> {
  return async (flowVersionIds) => {
    const audit: FlowVersionAudit = new Map();
    for (let i = 0; i < flowVersionIds.length; i += AUDIT_CHUNK) {
      const list = flowVersionIds
        .slice(i, i + AUDIT_CHUNK)
        .map((id) => `'${id.replace(/[^A-Za-z0-9]/g, '')}'`)
        .join(', ');
      const rows = await query<FlowAuditRecord>(
        `SELECT Id, LastModifiedDate, LastModifiedBy.Name FROM Flow WHERE Id IN (${list})`,
      ).catch(() =>
        query<FlowAuditRecord>(`SELECT Id, LastModifiedDate, LastModifiedById FROM Flow WHERE Id IN (${list})`).catch(
          () => [] as FlowAuditRecord[],
        ),
      );
      for (const row of rows) {
        audit.set(row.Id.slice(0, 15), {
          lastModifiedDate: row.LastModifiedDate ?? undefined,
          lastModifiedBy: row.LastModifiedBy?.Name ?? row.LastModifiedById ?? undefined,
        });
      }
    }
    return audit;
  };
}
