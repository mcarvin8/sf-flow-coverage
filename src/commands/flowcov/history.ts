import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Messages, SfError } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { historyLines, historyMarkdown } from '../../core/history.js';
import { readSnapshots } from '../../core/ledger.js';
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
      return { orgId, snapshots: snapshots.length, diffs: [] };
    }

    const diffs = diffLedger(snapshots);
    const output =
      flags['output-format'] === 'markdown'
        ? historyMarkdown(snapshots, diffs).trimEnd()
        : historyLines(snapshots, diffs).join('\n');
    this.log(output);
    return { orgId, snapshots: snapshots.length, diffs };
  }

  /** The ledger's org when it holds exactly one; otherwise asks for --org-id. */
  private async onlyOrg(ledgerDir: string): Promise<string> {
    const entries = await readdir(ledgerDir, { withFileTypes: true });
    const orgs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    if (orgs.length === 1) return orgs[0];
    if (orgs.length === 0) throw new SfError(messages.getMessage('error.emptyLedger', [join(ledgerDir)]));
    throw new SfError(messages.getMessage('error.chooseOrg', [ledgerDir, orgs.sort().join(', ')]));
  }
}
