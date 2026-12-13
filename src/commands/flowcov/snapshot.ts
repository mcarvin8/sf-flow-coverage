import { Messages } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';
import { type LedgerSnapshot, SNAPSHOT_TRIGGERS, salesforceCoveragePercent } from '../../core/ledger.js';
import { takeSnapshot } from '../../core/takeSnapshot.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-coverage', 'flowcov.snapshot');

export type SnapshotResult = LedgerSnapshot & { file: string };

export default class FlowcovSnapshot extends SfCommand<SnapshotResult> {
  public static override readonly summary = messages.getMessage('summary');
  public static override readonly description = messages.getMessage('description');
  public static override readonly examples = messages.getMessages('examples');

  public static override readonly flags = {
    'target-org': Flags.requiredOrg(),
    'api-version': Flags.orgApiVersion(),
    'ledger-dir': Flags.directory({
      summary: messages.getMessage('flags.ledger-dir.summary'),
      char: 'l',
      default: 'flow-ledger',
    }),
    'project-dir': Flags.directory({
      summary: messages.getMessage('flags.project-dir.summary'),
      char: 'd',
      default: '.',
      exists: true,
    }),
    trigger: Flags.option({
      summary: messages.getMessage('flags.trigger.summary'),
      options: SNAPSHOT_TRIGGERS,
      default: 'manual',
    })(),
    fingerprints: Flags.boolean({
      summary: messages.getMessage('flags.fingerprints.summary'),
      default: true,
      allowNo: true,
    }),
    activations: Flags.boolean({
      summary: messages.getMessage('flags.activations.summary'),
      default: true,
      allowNo: true,
    }),
  };

  public async run(): Promise<SnapshotResult> {
    const { flags } = await this.parse(FlowcovSnapshot);
    const org = flags['target-org'];
    this.spinner.start('Reading active Flows and their coverage');
    const { snapshot, file, activationsError } = await takeSnapshot({
      connection: org.getConnection(flags['api-version']),
      org: { orgId: org.getOrgId(), username: org.getUsername() },
      ledgerDir: flags['ledger-dir'],
      projectDir: flags['project-dir'],
      trigger: flags.trigger,
      fingerprints: flags.fingerprints,
      activations: flags.activations,
    });
    this.spinner.stop();
    if (activationsError) this.warn(messages.getMessage('warning.activations', [activationsError]));

    const { summary } = snapshot;
    const inactive = summary.coveredInactiveVersions ?? 0;
    const counted =
      inactive > 0 ? `, and ${inactive} latest inactive version(s) with a test, which Salesforce counts` : '';
    this.log(
      `Flow coverage: ${salesforceCoveragePercent(summary)}% as Salesforce calculates it (${summary.coveredFlows} of ${summary.countedFlows} active counted Flows have a test${counted}), plus ${summary.screenFlows} screen Flow(s).`,
    );
    this.logSuccess(`Saved snapshot to ${file}`);
    return { ...snapshot, file };
  }
}
