import { readFile } from 'node:fs/promises';
import { relative, sep } from 'node:path';

import { parseFlowXml } from './flowXml.js';
import { fingerprintHashFromXml, type LedgerFlow, type LedgerSnapshot } from './ledger.js';
import { findFlowFiles } from './projectFiles.js';

/**
 * How one Flow compares:
 * - `matches`: the same content on both sides.
 * - `differs`: active on both sides, with different content.
 * - `only-in-org`: active in the org, but not in the other side (no source file, or not active in the other org).
 * - `only-in-source`: `Active` in a source file, but not active in the org.
 * - `only-in-other-org`: active in the other org, but not in this one.
 * - `unknown`: active on both sides, but a side has no content hash to compare (`snapshot --no-fingerprints`).
 */
export type DriftStatus = 'matches' | 'differs' | 'only-in-org' | 'only-in-source' | 'only-in-other-org' | 'unknown';

export type DriftFlow = {
  flowName: string;
  status: DriftStatus;
  /** The org's active version, when it has one. */
  versionNumber?: number;
  /** The other org's active version, when comparing orgs. */
  otherVersionNumber?: number;
  /** Who last saved the org's active version, and when. */
  lastModifiedBy?: string;
  lastModifiedDate?: string;
  /** The source file, relative to the project, when comparing with source. */
  path?: string;
};

/** What the org's latest snapshot was compared with. */
export type DriftAgainst =
  | { kind: 'source'; projectDir: string; commit?: string }
  | { kind: 'org'; orgId: string; takenAt: string };

export type DriftResult = {
  orgId: string;
  /** When the compared snapshot was taken. */
  takenAt: string;
  against: DriftAgainst;
  /** True when any Flow differs or is active on only one side. `unknown` doesn't count. */
  drifted: boolean;
  counts: Record<DriftStatus, number>;
  /** Every Flow compared, sorted by name. */
  flows: DriftFlow[];
  /** Flow files that couldn't be read, and other problems that don't stop the comparison. */
  warnings: string[];
};

/** A Flow's source file, as drift needs it. */
export type SourceFlow = {
  /** Path relative to the project, with `/` separators. */
  path: string;
  /** True when the file's status is `Active`, so the org is expected to run it. */
  active: boolean;
  hash: string;
};

const DRIFT_STATUSES: DriftStatus[] = [
  'matches',
  'differs',
  'only-in-org',
  'only-in-source',
  'only-in-other-org',
  'unknown',
];

/** Managed package Flows (`ns__Name`) never have source in the customer's project. */
const isManaged = (flowName: string): boolean => flowName.includes('__');

const orgDetails = (flow: LedgerFlow): Partial<DriftFlow> => ({
  ...(flow.versionNumber === undefined ? {} : { versionNumber: flow.versionNumber }),
  ...(flow.lastModifiedBy === undefined ? {} : { lastModifiedBy: flow.lastModifiedBy }),
  ...(flow.lastModifiedDate === undefined ? {} : { lastModifiedDate: flow.lastModifiedDate }),
});

function result(
  snapshot: LedgerSnapshot,
  against: DriftAgainst,
  flows: DriftFlow[],
  warnings: string[] = [],
): DriftResult {
  const counts = Object.fromEntries(DRIFT_STATUSES.map((status) => [status, 0])) as Record<DriftStatus, number>;
  for (const flow of flows) counts[flow.status] += 1;
  const sorted = [...flows].sort((a, b) => a.flowName.localeCompare(b.flowName));
  return {
    orgId: snapshot.org.orgId,
    takenAt: snapshot.takenAt,
    against,
    drifted: sorted.some((f) => f.status !== 'matches' && f.status !== 'unknown'),
    counts,
    flows: sorted,
    warnings,
  };
}

/**
 * Reads every Flow file in the project with its content hash and whether its status is Active.
 * Files that can't be read as Flows are left out, each with a warning.
 */
export async function readSourceFlows(
  projectDir: string,
): Promise<{ flows: Map<string, SourceFlow>; warnings: string[] }> {
  const flows = new Map<string, SourceFlow>();
  const warnings: string[] = [];
  for (const [flowName, file] of await findFlowFiles(projectDir)) {
    const path = relative(projectDir, file).split(sep).join('/');
    try {
      const xml = await readFile(file, 'utf8');
      const active = (parseFlowXml(flowName, xml).status ?? 'Active') === 'Active';
      flows.set(flowName, { path, active, hash: fingerprintHashFromXml(xml) });
    } catch (error) {
      warnings.push(`Skipped ${path}: ${(error as Error).message}`);
    }
  }
  return { flows, warnings };
}

/**
 * Compares an org's snapshot with the project's Flow files: does the org run what's in source?
 * Managed package Flows are left out, since they have no source in the project.
 */
export function driftFromSource(
  snapshot: LedgerSnapshot,
  source: Map<string, SourceFlow>,
  against: Extract<DriftAgainst, { kind: 'source' }>,
  warnings: string[] = [],
): DriftResult {
  const flows: DriftFlow[] = [];
  const inOrg = new Set<string>();
  for (const flow of snapshot.flows) {
    if (isManaged(flow.flowName)) continue;
    inOrg.add(flow.flowName);
    const file = source.get(flow.flowName);
    const details = { flowName: flow.flowName, ...orgDetails(flow) };
    if (!file) {
      flows.push({ ...details, status: 'only-in-org' });
      continue;
    }
    const status: DriftStatus = !flow.fingerprintHash
      ? 'unknown'
      : flow.fingerprintHash === file.hash
        ? 'matches'
        : 'differs';
    flows.push({ ...details, path: file.path, status });
  }
  for (const [flowName, file] of source) {
    // A Draft or Obsolete file isn't expected to be active.
    if (!inOrg.has(flowName) && file.active) flows.push({ flowName, path: file.path, status: 'only-in-source' });
  }
  const notes = [...warnings];
  const taken = snapshot.git?.commit;
  if (taken && against.commit && taken !== against.commit) {
    // Not a match on hashes of the same commit, so source changes since the snapshot show as drift too.
    notes.push(
      `The snapshot was taken at commit ${taken.slice(0, 7)}, but the source is at ${against.commit.slice(0, 7)}. Flows changed between them show as drift until the org is deployed and snapshotted again.`,
    );
  }
  const unhashed = flows.filter((f) => f.status === 'unknown').length;
  if (unhashed > 0) {
    notes.push(
      `${unhashed} Flow(s) couldn't be compared: the snapshot has no content hashes (taken with --no-fingerprints).`,
    );
  }
  return result(snapshot, against, flows, notes);
}

/** Compares the latest snapshots of two orgs: do they run the same Flows? */
export function driftBetweenOrgs(snapshot: LedgerSnapshot, other: LedgerSnapshot): DriftResult {
  const flows: DriftFlow[] = [];
  const theirs = new Map(other.flows.map((flow) => [flow.flowName, flow]));
  for (const flow of snapshot.flows) {
    const match = theirs.get(flow.flowName);
    theirs.delete(flow.flowName);
    const details = { flowName: flow.flowName, ...orgDetails(flow) };
    if (!match) {
      flows.push({ ...details, status: 'only-in-org' });
      continue;
    }
    const status: DriftStatus =
      !flow.fingerprintHash || !match.fingerprintHash
        ? 'unknown'
        : flow.fingerprintHash === match.fingerprintHash
          ? 'matches'
          : 'differs';
    flows.push({
      ...details,
      ...(match.versionNumber === undefined ? {} : { otherVersionNumber: match.versionNumber }),
      status,
    });
  }
  for (const flow of theirs.values()) {
    flows.push({
      flowName: flow.flowName,
      ...(flow.versionNumber === undefined ? {} : { otherVersionNumber: flow.versionNumber }),
      status: 'only-in-other-org',
    });
  }
  const warnings = flows.some((f) => f.status === 'unknown')
    ? ["Some Flows couldn't be compared: a snapshot has no content hashes (taken with --no-fingerprints)."]
    : [];
  return result(snapshot, { kind: 'org', orgId: other.org.orgId, takenAt: other.takenAt }, flows, warnings);
}

/** `2026-12-13T01:03:33.123Z` as `2026-12-13 01:03:33 UTC`. */
const time = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;

/** What a status means, in words, for the kind of comparison. */
export function driftStatusLabel(status: DriftStatus, against: DriftAgainst): string {
  const source = against.kind === 'source';
  switch (status) {
    case 'matches':
      return 'Matches';
    case 'differs':
      return source ? 'Differs from source' : 'Differs between orgs';
    case 'only-in-org':
      return source ? 'Active, no source file' : 'Active only in this org';
    case 'only-in-source':
      return 'In source as Active, not active in the org';
    case 'only-in-other-org':
      return `Active only in ${against.kind === 'org' ? against.orgId : 'the other org'}`;
    case 'unknown':
      return 'Not compared (no content hash)';
  }
}

/** `2 differ from source`: a count of Flows with one status. */
function countPhrase(status: DriftStatus, count: number, against: DriftAgainst): string {
  const source = against.kind === 'source';
  switch (status) {
    case 'matches':
      return `${count} match`;
    case 'differs':
      return `${count} differ${source ? ' from source' : ''}`;
    case 'only-in-org':
      return source ? `${count} active with no source file` : `${count} active only in this org`;
    case 'only-in-source':
      return `${count} Active in source but not in the org`;
    case 'only-in-other-org':
      return `${count} active only in the other org`;
    case 'unknown':
      return `${count} not compared`;
  }
}

/** One line: what was compared with what, and the counts. */
export function driftSummary(drift: DriftResult, name: (text: string) => string = (t) => t): string {
  const { against } = drift;
  const other =
    against.kind === 'source'
      ? `${against.projectDir === '.' ? 'source' : `source in ${name(against.projectDir)}`}${against.commit ? ` at commit ${name(against.commit.slice(0, 7))}` : ''}`
      : `org ${name(against.orgId)} (snapshot ${time(against.takenAt)})`;
  const counts = DRIFT_STATUSES.filter((status) => drift.counts[status] > 0)
    .map((status) => countPhrase(status, drift.counts[status], against))
    .join(', ');
  const verdict = drift.drifted ? 'Drift found' : 'No drift';
  return `${verdict}: org ${name(drift.orgId)} (snapshot ${time(drift.takenAt)}) compared with ${other}. ${counts || 'No Flows to compare'}.`;
}

/** The Flows that don't match, as table rows. */
export function driftRows(drift: DriftResult): Array<Record<string, string>> {
  return drift.flows
    .filter((flow) => flow.status !== 'matches')
    .map((flow) => ({
      Flow: flow.flowName,
      Drift: driftStatusLabel(flow.status, drift.against),
      Version: flow.versionNumber === undefined ? '' : String(flow.versionNumber),
      ...(drift.against.kind === 'org'
        ? { 'Other Version': flow.otherVersionNumber === undefined ? '' : String(flow.otherVersionNumber) }
        : {}),
      'Last Saved By': flow.lastModifiedBy ?? '',
      'Last Saved': flow.lastModifiedDate?.slice(0, 10) ?? '',
    }));
}

const cell = (value: string): string => value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
const code = (text: string): string => `\`${text.replace(/`/g, "'")}\``;

/** The drift report as Markdown, for a pull request comment or a GitHub job summary. */
export function driftMarkdown(drift: DriftResult): string {
  const lines = ['## Flow drift', '', driftSummary(drift, code), ''];
  const rows = driftRows(drift);
  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    lines.push(
      `| ${headers.join(' | ')} |`,
      `| ${headers.map(() => '---').join(' | ')} |`,
      ...rows.map((row) => `| ${headers.map((h) => (h === 'Flow' ? code(row[h]) : cell(row[h]))).join(' | ')} |`),
      '',
    );
  }
  if (drift.warnings.length > 0) {
    lines.push('> [!WARNING]', ...drift.warnings.map((w) => `> - ${w}`), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
