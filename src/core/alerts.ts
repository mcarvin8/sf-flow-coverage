import type { LedgerDiff, LedgerEvent } from './ledgerDiff.js';

/**
 * What `history --fail-on` can alert on:
 * - `coverage-lost`: an Apex test ran a Flow's active version, and none does now (including because
 *   the Flow was saved as a new version, which Salesforce deletes coverage for).
 * - `coverage-dropped`: org-wide Flow coverage went down.
 * - `untested-activation`: a version of a Flow that counts toward deploy-as-active became active with
 *   no Apex test: a newly active Flow, or a new version of one.
 * - `version-changed`, `flow-activated`, `flow-deactivated`: any change of that kind, for teams that
 *   want to hear about every Flow change in an org such as production.
 */
export const ALERT_KINDS = [
  'coverage-lost',
  'coverage-dropped',
  'untested-activation',
  'version-changed',
  'flow-activated',
  'flow-deactivated',
] as const;

export type AlertKind = (typeof ALERT_KINDS)[number];

/** An event that matched an alert, and which alert it matched. */
export type Alert = { alert: AlertKind; event: LedgerEvent };

function matches(alert: AlertKind, event: LedgerEvent): boolean {
  switch (alert) {
    case 'coverage-lost':
      return event.kind === 'coverage-lost';
    case 'coverage-dropped':
      return event.kind === 'coverage-percent-changed' && event.to < event.from;
    case 'untested-activation':
      return (event.kind === 'flow-activated' || event.kind === 'version-changed') && event.untested === true;
    default:
      return event.kind === alert;
  }
}

/** The events of one diff that match any of the alerts, in the diff's order, each once. */
export function matchAlerts(diff: LedgerDiff, alerts: readonly AlertKind[]): Alert[] {
  const found: Alert[] = [];
  for (const event of diff.events) {
    const alert = alerts.find((kind) => matches(kind, event));
    if (alert) found.push({ alert, event });
  }
  return found;
}
