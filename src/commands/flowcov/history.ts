import { Messages, SfError } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { ALERT_KINDS, type Alert, matchAlerts } from '../../core/alerts.js';
import { describeAlert, historyLines, historyMarkdown } from '../../core/history.js';
import { ledgerOrgIds, readSnapshots } from '../../core/ledger.js';
import { diffLedger, type LedgerDiff } from '../../core/ledgerDiff.js';
import { OUTPUT_FORMATS } from '../../core/markdown.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-coverage', 'flowcov.history');

export type HistoryResult = {
  orgId: string;
  /** Snapshots read for the org. */
  snapshots: number;
  /** What changed between each pair of consecutive snapshots, oldest first. */
  diffs: LedgerDiff[];
  /** Events in the latest change that matched --fail-on. */
  alerts: Alert[];
};

export default class FlowcovHistory extends SfCommand<HistoryResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');

  public static override readonly flags = {
    'ledger-dir': Flags.directory({
      summary: messages.getMessage('flags.ledger-dir.summary'),
      char: 'l',
      default: 'flow-ledger',
      exists: true,
    }),
    'org-id': Flags.string({
      summary: messages.getMessage('flags.org-id.summary'),
    }),
    'fail-on': Flags.option({
      summary: messages.getMessage('flags.fail-on.summary'),
      description: messages.getMessage('flags.fail-on.description'),
      options: ALERT_KINDS,
      multiple: true,
    })(),
    'output-format': Flags.option({
      summary: messages.getMessage('flags.output-format.summary'),
      options: OUTPUT_FORMATS,
      default: 'human',
    })(),
  };

  public async run(): Promise<HistoryResult> {
    const { flags } = await this.parse(FlowcovHistory);
    const ledgerDir = flags['ledger-dir'];
    const orgId = flags['org-id'] ?? (await this.onlyOrg(ledgerDir));
    const snapshots = await readSnapshots(ledgerDir, orgId).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        throw new SfError(messages.getMessage('error.noSuchOrg', [orgId, ledgerDir]));
      }
      throw error;
    });
    if (snapshots.length < 2) {
      this.log(messages.getMessage('info.tooFewSnapshots', [snapshots.length, orgId]));
      return { orgId, snapshots: snapshots.length, diffs: [], alerts: [] };
    }

    const diffs = diffLedger(snapshots);
    // Only the latest change can alert, so an old event doesn't fail every run after it.
    const alerts = flags['fail-on'] ? matchAlerts(diffs[diffs.length - 1], flags['fail-on']) : [];
    if (alerts.length > 0) process.exitCode = 1;
    if (flags['output-format'] === 'markdown') {
      this.log(historyMarkdown(snapshots, diffs, alerts).trimEnd());
    } else {
      this.log(historyLines(snapshots, diffs).join('\n'));
      for (const alert of alerts) this.warn(describeAlert(alert));
    }
    return { orgId, snapshots: snapshots.length, diffs, alerts };
  }

  /** The ledger's org when it holds exactly one; otherwise asks for --org-id. */
  private async onlyOrg(ledgerDir: string): Promise<string> {
    const orgs = await ledgerOrgIds(ledgerDir);
    if (orgs.length === 1) return orgs[0];
    if (orgs.length === 0) throw new SfError(messages.getMessage('error.emptyLedger', [ledgerDir]));
    throw new SfError(messages.getMessage('error.chooseOrg', [ledgerDir, orgs.join(', ')]));
  }
}
