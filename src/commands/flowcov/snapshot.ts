import { readFileSync } from 'node:fs';
import { Messages } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';
import { readIsSandbox } from '../../core/flowSettings.js';
import { headCommit } from '../../core/git.js';
import {
  buildSnapshot,
  flowVersionAudit,
  type LedgerSnapshot,
  SNAPSHOT_TRIGGERS,
  writeSnapshot,
} from '../../core/ledger.js';
import { OrgCoverageSource } from '../../core/orgCoverageSource.js';
import { dataQuery, toolingQuery } from '../../core/toolingQuery.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-coverage', 'flowcov.snapshot');

/** This plugin's name and version, read from its package.json (in `lib/` and `src/` alike, three folders up). */
const pjson = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as {
  name: string;
  version: string;
};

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
  };

  public async run(): Promise<SnapshotResult> {
    const { flags } = await this.parse(FlowcovSnapshot);
    const org = flags['target-org'];
    const connection = org.getConnection(flags['api-version']);
    const query = toolingQuery(connection);

    this.spinner.start('Reading active Flows and their coverage');
    const snapshot = await buildSnapshot({
      source: new OrgCoverageSource(query),
      org: {
        orgId: org.getOrgId(),
        username: org.getUsername(),
        instanceUrl: connection.instanceUrl,
        isSandbox: await readIsSandbox(dataQuery(connection)),
      },
      trigger: flags.trigger,
      tool: `${pjson.name}@${pjson.version}`,
      gitCommit: await headCommit(flags['project-dir']),
      versionAudit: flowVersionAudit(query),
      fingerprints: flags.fingerprints,
    });
    const file = await writeSnapshot(flags['ledger-dir'], snapshot);
    this.spinner.stop();

    const { summary } = snapshot;
    this.log(
      `Flow coverage: ${summary.coveragePercent}% of active counted Flows (${summary.coveredFlows} of ${summary.countedFlows}), plus ${summary.screenFlows} screen Flow(s).`,
    );
    this.logSuccess(`Saved snapshot to ${file}`);
    return { ...snapshot, file };
  }
}
