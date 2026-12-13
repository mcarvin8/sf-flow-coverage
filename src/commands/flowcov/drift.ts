import { Messages, SfError } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import {
  type DriftResult,
  driftBetweenOrgs,
  driftFromSource,
  driftMarkdown,
  driftRows,
  driftSummary,
  readSourceFlows,
} from '../../core/drift.js';
import { headCommit } from '../../core/git.js';
import { type LedgerSnapshot, ledgerOrgIds, readSnapshots } from '../../core/ledger.js';
import { OUTPUT_FORMATS } from '../../core/markdown.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-coverage', 'flowcov.drift');

export default class FlowcovDrift extends SfCommand<DriftResult> {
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
    'project-dir': Flags.directory({
      summary: messages.getMessage('flags.project-dir.summary'),
      char: 'd',
      default: '.',
      exists: true,
    }),
    'compare-org-id': Flags.string({
      summary: messages.getMessage('flags.compare-org-id.summary'),
    }),
    'fail-on-drift': Flags.boolean({
      summary: messages.getMessage('flags.fail-on-drift.summary'),
      default: false,
    }),
    'output-format': Flags.option({
      summary: messages.getMessage('flags.output-format.summary'),
      options: OUTPUT_FORMATS,
      default: 'human',
    })(),
  };

  public async run(): Promise<DriftResult> {
    const { flags } = await this.parse(FlowcovDrift);
    const ledgerDir = flags['ledger-dir'];
    const orgId = flags['org-id'] ?? (await this.onlyOrg(ledgerDir));
    const snapshot = await this.latest(ledgerDir, orgId);

    let drift: DriftResult;
    const other = flags['compare-org-id'];
    if (other) {
      if (other === orgId) throw new SfError(messages.getMessage('error.sameOrg', [orgId]));
      drift = driftBetweenOrgs(snapshot, await this.latest(ledgerDir, other));
    } else {
      const projectDir = flags['project-dir'];
      const { flows, warnings } = await readSourceFlows(projectDir);
      const commit = await headCommit(projectDir);
      drift = driftFromSource(snapshot, flows, { kind: 'source', projectDir, ...(commit ? { commit } : {}) }, warnings);
    }

    if (drift.drifted && flags['fail-on-drift']) process.exitCode = 1;
    if (flags['output-format'] === 'markdown') {
      this.log(driftMarkdown(drift).trimEnd());
      return drift;
    }
    this.log(driftSummary(drift));
    const rows = driftRows(drift);
    if (rows.length > 0) this.table({ data: rows });
    for (const warning of drift.warnings) this.warn(warning);
    return drift;
  }

  /** The org's latest snapshot. */
  private async latest(ledgerDir: string, orgId: string): Promise<LedgerSnapshot> {
    const snapshots = await readSnapshots(ledgerDir, orgId).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') throw new SfError(messages.getMessage('error.noSuchOrg', [orgId, ledgerDir]));
      throw error;
    });
    const latest = snapshots.at(-1);
    if (!latest) throw new SfError(messages.getMessage('error.noSuchOrg', [orgId, ledgerDir]));
    return latest;
  }

  /** The ledger's org when it holds exactly one; otherwise asks for --org-id. */
  private async onlyOrg(ledgerDir: string): Promise<string> {
    const orgs = await ledgerOrgIds(ledgerDir);
    if (orgs.length === 1) return orgs[0];
    if (orgs.length === 0) throw new SfError(messages.getMessage('error.emptyLedger', [ledgerDir]));
    throw new SfError(messages.getMessage('error.chooseOrg', [ledgerDir, orgs.join(', ')]));
  }
}
