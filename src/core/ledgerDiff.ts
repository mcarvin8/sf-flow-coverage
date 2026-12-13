import { type LedgerFlow, type LedgerSnapshot, type SnapshotTrigger, salesforceCoveragePercent } from './ledger.js';

/**
 * Who saved a Flow version and when, and who activated it and when (from the Setup Audit Trail),
 * as the snapshot recorded them.
 */
type SavedBy = {
  lastModifiedBy?: string;
  lastModifiedDate?: string;
  activatedBy?: string;
  activatedAt?: string;
  activatedByDelegate?: string;
};

/**
 * Something that changed in one org between two snapshots. Every report on the ledger (history,
 * alerts, a dashboard) is built from these.
 */
export type LedgerEvent =
  /** Org-wide coverage, as Salesforce calculates it for deploy-as-active, went up or down. */
  | { kind: 'coverage-percent-changed'; from: number; to: number }
  /** A Flow has an active version now and didn't before. */
  | ({
      kind: 'flow-activated';
      flowName: string;
      versionNumber?: number;
      /** True when the Flow counts toward deploy-as-active and no Apex test runs it. */
      untested?: true;
    } & SavedBy)
  /** A Flow had an active version before and has none now. */
  | { kind: 'flow-deactivated'; flowName: string; versionNumber?: number }
  /** A different version of the Flow is active. */
  | ({
      kind: 'version-changed';
      flowName: string;
      fromVersion?: number;
      toVersion?: number;
      /** False when the new version's content hashes the same as the old one's. Undefined without hashes. */
      contentChanged?: boolean;
      /** True when the Flow counts toward deploy-as-active and no Apex test runs the new version. */
      untested?: true;
    } & SavedBy)
  /**
   * No Apex test runs the active version any more. With `versionChanged`, it's because the Flow was
   * saved as a new version, which Salesforce deletes coverage for; without it, the coverage itself
   * went away (tests deleted, or coverage cleared).
   */
  | { kind: 'coverage-lost'; flowName: string; versionChanged: boolean }
  /** An Apex test runs the active version now and didn't before. */
  | { kind: 'coverage-gained'; flowName: string }
  /** Tests run more or fewer of the active version's elements. */
  | {
      kind: 'element-coverage-changed';
      flowName: string;
      from: { covered: number; total: number };
      to: { covered: number; total: number };
    };

export type LedgerEventKind = LedgerEvent['kind'];

/** What changed in one org from one snapshot to the next. */
export type LedgerDiff = {
  orgId: string;
  /** `takenAt` of the earlier snapshot. */
  from: string;
  /** `takenAt` of the later snapshot. */
  to: string;
  /** What started the later snapshot. */
  trigger: SnapshotTrigger;
  /** The commit checked out when the later snapshot was taken, when it recorded one. */
  commit?: string;
  /** Org-wide change first, then each Flow's changes, Flows sorted by name. */
  events: LedgerEvent[];
};

const savedBy = (flow: LedgerFlow): SavedBy => ({
  ...(flow.lastModifiedBy === undefined ? {} : { lastModifiedBy: flow.lastModifiedBy }),
  ...(flow.lastModifiedDate === undefined ? {} : { lastModifiedDate: flow.lastModifiedDate }),
  ...(flow.activatedBy === undefined ? {} : { activatedBy: flow.activatedBy }),
  ...(flow.activatedAt === undefined ? {} : { activatedAt: flow.activatedAt }),
  ...(flow.activatedByDelegate === undefined ? {} : { activatedByDelegate: flow.activatedByDelegate }),
});

/** Version IDs as 15 characters, so the 15- and 18-character forms of one ID compare equal. */
const versionKey = (flow: LedgerFlow): string => flow.flowVersionId.slice(0, 15);

/** The changes to one Flow that was active in both snapshots. */
function flowEvents(before: LedgerFlow, after: LedgerFlow): LedgerEvent[] {
  const events: LedgerEvent[] = [];
  const flowName = after.flowName;
  const versionChanged = versionKey(before) !== versionKey(after);
  if (versionChanged) {
    events.push({
      kind: 'version-changed',
      flowName,
      fromVersion: before.versionNumber,
      toVersion: after.versionNumber,
      ...(before.fingerprintHash && after.fingerprintHash
        ? { contentChanged: before.fingerprintHash !== after.fingerprintHash }
        : {}),
      ...(after.counted && after.covered === false ? { untested: true as const } : {}),
      ...savedBy(after),
    });
  }
  // Screen Flows have no coverage to compare: no Apex test can run them.
  if (!after.counted || before.covered === undefined || after.covered === undefined) return events;
  if (before.covered && !after.covered) {
    events.push({ kind: 'coverage-lost', flowName, versionChanged });
  } else if (!before.covered && after.covered) {
    events.push({ kind: 'coverage-gained', flowName });
  } else if (
    before.covered &&
    after.covered &&
    !versionChanged &&
    (before.elementsCovered !== after.elementsCovered || before.elementsTotal !== after.elementsTotal)
  ) {
    // A new version's element counts aren't comparable with the old version's.
    events.push({
      kind: 'element-coverage-changed',
      flowName,
      from: { covered: before.elementsCovered ?? 0, total: before.elementsTotal ?? 0 },
      to: { covered: after.elementsCovered ?? 0, total: after.elementsTotal ?? 0 },
    });
  }
  return events;
}

/**
 * What changed in one org between two of its snapshots, oldest first. Throws when the snapshots
 * are from different orgs: comparing orgs is a drift question, not a history one.
 */
export function diffSnapshots(previous: LedgerSnapshot, current: LedgerSnapshot): LedgerDiff {
  if (previous.org.orgId !== current.org.orgId) {
    throw new Error(
      `Snapshots are from different orgs (${previous.org.orgId} and ${current.org.orgId}); compare one org's snapshots.`,
    );
  }
  const events: LedgerEvent[] = [];
  const from = salesforceCoveragePercent(previous.summary);
  const to = salesforceCoveragePercent(current.summary);
  if (from !== to) events.push({ kind: 'coverage-percent-changed', from, to });
  const before = new Map(previous.flows.map((flow) => [flow.flowName, flow]));
  const after = new Map(current.flows.map((flow) => [flow.flowName, flow]));
  const names = [...new Set([...before.keys(), ...after.keys()])].sort((a, b) => a.localeCompare(b));
  for (const name of names) {
    const old = before.get(name);
    const now = after.get(name);
    if (old && now) events.push(...flowEvents(old, now));
    else if (now)
      events.push({
        kind: 'flow-activated',
        flowName: name,
        versionNumber: now.versionNumber,
        ...(now.counted && now.covered === false ? { untested: true as const } : {}),
        ...savedBy(now),
      });
    else if (old) events.push({ kind: 'flow-deactivated', flowName: name, versionNumber: old.versionNumber });
  }
  return {
    orgId: current.org.orgId,
    from: previous.takenAt,
    to: current.takenAt,
    trigger: current.trigger,
    ...(current.git ? { commit: current.git.commit } : {}),
    events,
  };
}

/**
 * Each consecutive pair of one org's snapshots, diffed. Snapshots are sorted by `takenAt` first, so
 * they can be given in any order.
 */
export function diffLedger(snapshots: LedgerSnapshot[]): LedgerDiff[] {
  const sorted = [...snapshots].sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  return sorted.slice(1).map((snapshot, index) => diffSnapshots(sorted[index], snapshot));
}
