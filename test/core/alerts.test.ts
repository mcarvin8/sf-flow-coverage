import { describe, expect, it } from 'vitest';

import { ALERT_KINDS, matchAlerts } from '../../src/core/alerts.js';
import type { LedgerDiff, LedgerEvent } from '../../src/core/ledgerDiff.js';

const diff = (events: LedgerEvent[]): LedgerDiff => ({
  orgId: '00D',
  from: '2026-12-13T00:00:00.000Z',
  to: '2026-12-14T00:00:00.000Z',
  trigger: 'scheduled',
  events,
});

const DROP: LedgerEvent = { kind: 'coverage-percent-changed', from: 100, to: 66.7 };
const RISE: LedgerEvent = { kind: 'coverage-percent-changed', from: 66.7, to: 100 };
const LOST: LedgerEvent = { kind: 'coverage-lost', flowName: 'A', versionChanged: true };
const GAINED: LedgerEvent = { kind: 'coverage-gained', flowName: 'B' };
const UNTESTED: LedgerEvent = { kind: 'flow-activated', flowName: 'C', versionNumber: 1, untested: true };
const TESTED: LedgerEvent = { kind: 'flow-activated', flowName: 'D', versionNumber: 1 };
const VERSION: LedgerEvent = { kind: 'version-changed', flowName: 'A', fromVersion: 1, toVersion: 2 };
const GONE: LedgerEvent = { kind: 'flow-deactivated', flowName: 'E', versionNumber: 3 };
const UNTESTED_VERSION: LedgerEvent = {
  kind: 'version-changed',
  flowName: 'F',
  fromVersion: 4,
  toVersion: 5,
  untested: true,
};

describe('matchAlerts', () => {
  const all = diff([DROP, VERSION, LOST, GAINED, UNTESTED, TESTED, GONE]);

  it('matches only the alerts asked for, in the order of the diff', () => {
    expect(matchAlerts(all, ['coverage-lost', 'coverage-dropped'])).toEqual([
      { alert: 'coverage-dropped', event: DROP },
      { alert: 'coverage-lost', event: LOST },
    ]);
    expect(matchAlerts(all, [])).toEqual([]);
  });

  it('alerts on coverage going down, not up', () => {
    expect(matchAlerts(diff([RISE]), ['coverage-dropped'])).toEqual([]);
  });

  it('alerts on activations only of untested counted Flows for untested-activation, and on every one for flow-activated', () => {
    expect(matchAlerts(all, ['untested-activation'])).toEqual([{ alert: 'untested-activation', event: UNTESTED }]);
    expect(matchAlerts(all, ['flow-activated']).map((a) => a.event)).toEqual([UNTESTED, TESTED]);
  });

  it('alerts on an untested new version of a Flow for untested-activation, not on a tested one', () => {
    expect(matchAlerts(diff([VERSION, UNTESTED_VERSION]), ['untested-activation'])).toEqual([
      { alert: 'untested-activation', event: UNTESTED_VERSION },
    ]);
  });

  it('matches every change of a kind for version-changed and flow-deactivated', () => {
    expect(matchAlerts(all, ['version-changed', 'flow-deactivated'])).toEqual([
      { alert: 'version-changed', event: VERSION },
      { alert: 'flow-deactivated', event: GONE },
    ]);
  });

  it('lists an event once, under the first alert that matches it', () => {
    expect(matchAlerts(diff([UNTESTED]), ['untested-activation', 'flow-activated'])).toEqual([
      { alert: 'untested-activation', event: UNTESTED },
    ]);
    expect(matchAlerts(all, ALERT_KINDS).map((a) => a.event)).toEqual([DROP, VERSION, LOST, UNTESTED, TESTED, GONE]);
  });
});
