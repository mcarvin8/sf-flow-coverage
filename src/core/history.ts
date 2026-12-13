import type { Alert } from './alerts.js';
import { type LedgerSnapshot, salesforceCoveragePercent } from './ledger.js';
import type { LedgerDiff, LedgerEvent } from './ledgerDiff.js';

/** How a Flow's name is shown: inline code in Markdown, as is in the terminal. */
type NameStyle = (name: string) => string;

const plain: NameStyle = (name) => name;
const code: NameStyle = (name) => `\`${name.replace(/`/g, "'")}\``;

/** `2026-12-13T01:03:33.123Z` as `2026-12-13 01:03:33 UTC`. */
export function formatSnapshotTime(takenAt: string): string {
  return `${takenAt.slice(0, 10)} ${takenAt.slice(11, 19)} UTC`;
}

type WhoChanged = {
  lastModifiedBy?: string;
  lastModifiedDate?: string;
  activatedBy?: string;
  activatedAt?: string;
  activatedByDelegate?: string;
};

/**
 * ` by Ada at 2026-12-13 01:52:15 UTC`, with who was logged in as Ada if someone was, or as much of
 * it as the snapshot recorded from the Setup Audit Trail. Empty without an activation time.
 */
function activatedBy(event: WhoChanged): string {
  if (!event.activatedAt) return '';
  const by = event.activatedBy ? ` by ${event.activatedBy}` : '';
  const delegate = event.activatedByDelegate ? ` (${event.activatedByDelegate} logged in as them)` : '';
  return `${by}${delegate} at ${formatSnapshotTime(event.activatedAt)}`;
}

/**
 * ` (saved by Ada on 2026-12-13)`, or as much of it as the snapshot recorded. Left out when the
 * activation already names the same person.
 */
function savedBy(event: WhoChanged): string {
  if (event.activatedAt && event.activatedBy && event.activatedBy === event.lastModifiedBy) return '';
  const by = event.lastModifiedBy ? `by ${event.lastModifiedBy}` : '';
  const on = event.lastModifiedDate ? `on ${event.lastModifiedDate.slice(0, 10)}` : '';
  const parts = [by, on].filter(Boolean).join(' ');
  return parts ? ` (saved ${parts})` : '';
}

const version = (number: number | undefined): string => `version ${number ?? '?'}`;

/** One event as a sentence. */
export function describeLedgerEvent(event: LedgerEvent, name: NameStyle = plain): string {
  switch (event.kind) {
    case 'coverage-percent-changed':
      return `Org-wide Flow coverage went from ${event.from}% to ${event.to}%.`;
    case 'flow-activated':
      return `${name(event.flowName)} was activated as ${version(event.versionNumber)}${activatedBy(event)}${event.untested ? ', with no Apex test running it' : ''}${savedBy(event)}.`;
    case 'flow-deactivated':
      return `${name(event.flowName)} is no longer active (it was ${version(event.versionNumber)}).`;
    case 'version-changed': {
      const same = event.contentChanged === false ? ', with the same content' : '';
      const untested = event.untested ? ', with no Apex test running it' : '';
      const activated = event.activatedAt ? `, activated${activatedBy(event)}` : '';
      return `${name(event.flowName)} changed from ${version(event.fromVersion)} to ${version(event.toVersion)}${activated}${same}${untested}${savedBy(event)}.`;
    }
    case 'coverage-lost':
      return event.versionChanged
        ? `${name(event.flowName)} lost its coverage: no Apex test has run the new version yet, since Salesforce deletes coverage when a Flow is saved.`
        : `${name(event.flowName)} lost its coverage: no Apex test runs it any more.`;
    case 'coverage-gained':
      return `${name(event.flowName)} is now run by an Apex test.`;
    case 'element-coverage-changed':
      return `${name(event.flowName)}: tests now run ${event.to.covered} of ${event.to.total} elements (was ${event.from.covered} of ${event.from.total}).`;
  }
}

/** `ci, commit 77149ae` for a diff's later snapshot. */
function context(diff: LedgerDiff, name: NameStyle): string {
  return diff.commit ? `${diff.trigger}, commit ${name(diff.commit.slice(0, 7))}` : diff.trigger;
}

/** One line on the ledger as a whole: how many snapshots, over what period, and coverage then and now. */
function overview(snapshots: LedgerSnapshot[]): string {
  const first = snapshots[0];
  const last = snapshots[snapshots.length - 1];
  const from = salesforceCoveragePercent(first.summary);
  const to = salesforceCoveragePercent(last.summary);
  const coverage = from === to ? `stayed at ${to}%` : `went from ${from}% to ${to}%`;
  return `${snapshots.length} snapshots from ${formatSnapshotTime(first.takenAt)} to ${formatSnapshotTime(last.takenAt)}. Org-wide Flow coverage ${coverage}.`;
}

/** Diffs with something in them, newest first. */
const changes = (diffs: LedgerDiff[]): LedgerDiff[] => diffs.filter((d) => d.events.length > 0).reverse();

/** The history as plain lines for the terminal, newest change first. */
export function historyLines(snapshots: LedgerSnapshot[], diffs: LedgerDiff[]): string[] {
  const lines = [overview(snapshots)];
  const changed = changes(diffs);
  if (changed.length === 0) return [...lines, '', 'No changes between snapshots.'];
  for (const diff of changed) {
    lines.push('', `${formatSnapshotTime(diff.to)} (${context(diff, plain)})`);
    lines.push(...diff.events.map((event) => `  - ${describeLedgerEvent(event)}`));
  }
  return lines;
}

/** One alert as a sentence: which alert, then the event. */
export function describeAlert(alert: Alert, name: NameStyle = plain): string {
  return `${alert.alert}: ${describeLedgerEvent(alert.event, name)}`;
}

/**
 * The history as Markdown, for a pull request comment or a GitHub job summary
 * (`$GITHUB_STEP_SUMMARY`), newest change first. Alerts from the latest change come first.
 */
export function historyMarkdown(snapshots: LedgerSnapshot[], diffs: LedgerDiff[], alerts: Alert[] = []): string {
  const lines = ['## Flow coverage history', '', `Org ${code(snapshots[0].org.orgId)}. ${overview(snapshots)}`, ''];
  if (alerts.length > 0) {
    lines.push(
      '> [!CAUTION]',
      `> ${alerts.length} alert(s) in the latest change:`,
      ...alerts.map((alert) => `> - ${describeAlert(alert, code)}`),
      '',
    );
  }
  const changed = changes(diffs);
  if (changed.length === 0) lines.push('No changes between snapshots.', '');
  for (const diff of changed) {
    lines.push(`### ${formatSnapshotTime(diff.to)} (${context(diff, code)})`, '');
    lines.push(...diff.events.map((event) => `- ${describeLedgerEvent(event, code)}`), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
