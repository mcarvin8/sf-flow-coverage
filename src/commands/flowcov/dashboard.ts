import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Messages, SfError } from '@salesforce/core';
import { Flags, SfCommand } from '@salesforce/sf-plugins-core';

import { type DashboardOrg, dashboardHtml } from '../../core/dashboard.js';
import { driftFromSource, readSourceFlows } from '../../core/drift.js';
import { DEFAULT_THRESHOLD } from '../../core/flowTypes.js';
import { headCommit } from '../../core/git.js';
import { ledgerOrgIds, readSnapshots, salesforceCoveragePercent } from '../../core/ledger.js';
import { diffLedger } from '../../core/ledgerDiff.js';

Messages.importMessagesDirectoryFromMetaUrl(import.meta.url);
const messages = Messages.loadMessages('sf-flow-coverage', 'flowcov.dashboard');

/** This plugin's name and version, read from its package.json (in `lib/` and `src/` alike, three folders up). */
const pjson = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as {
  name: string;
  version: string;
};

export type DashboardResult = {
  /** The page written. */
  file: string;
  /** Each org on the page, with its snapshot count and whether it drifted from source (when compared). */
  orgs: Array<{ orgId: string; snapshots: number; coveragePercent: number; drifted?: boolean }>;
};

export default class FlowcovDashboard extends SfCommand<DashboardResult> {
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
    'output-dir': Flags.directory({
      summary: messages.getMessage('flags.output-dir.summary'),
      char: 'r',
      default: 'flow-dashboard',
    }),
    'project-dir': Flags.directory({
      summary: messages.getMessage('flags.project-dir.summary'),
      char: 'd',
      default: '.',
      exists: true,
    }),
    drift: Flags.boolean({
      summary: messages.getMessage('flags.drift.summary'),
      default: true,
      allowNo: true,
    }),
    threshold: Flags.integer({
      summary: messages.getMessage('flags.threshold.summary'),
      default: DEFAULT_THRESHOLD,
      min: 0,
      max: 100,
    }),
  };

  public async run(): Promise<DashboardResult> {
    const { flags } = await this.parse(FlowcovDashboard);
    const ledgerDir = flags['ledger-dir'];
    const orgIds = await ledgerOrgIds(ledgerDir);
    if (orgIds.length === 0) throw new SfError(messages.getMessage('error.emptyLedger', [ledgerDir]));

    // Compare with source only when the project has Flow files to compare with.
    const projectDir = flags['project-dir'];
    const source = flags.drift ? await readSourceFlows(projectDir) : undefined;
    const compare = source && source.flows.size > 0;
    const commit = compare ? await headCommit(projectDir) : undefined;

    const orgs: DashboardOrg[] = [];
    for (const orgId of orgIds) {
      const snapshots = await readSnapshots(ledgerDir, orgId);
      if (snapshots.length === 0) continue;
      const latest = snapshots[snapshots.length - 1];
      orgs.push({
        snapshots,
        diffs: diffLedger(snapshots),
        ...(compare
          ? {
              drift: driftFromSource(latest, source.flows, {
                kind: 'source',
                projectDir,
                ...(commit ? { commit } : {}),
              }),
            }
          : {}),
      });
    }

    const outputDir = flags['output-dir'];
    await mkdir(outputDir, { recursive: true });
    const file = join(outputDir, 'index.html');
    await writeFile(
      file,
      dashboardHtml(orgs, {
        threshold: flags.threshold,
        generatedAt: new Date(),
        tool: `${pjson.name}@${pjson.version}`,
      }),
      'utf8',
    );
    for (const warning of source?.warnings ?? []) this.warn(warning);
    for (const org of orgs) {
      const orgId = org.snapshots[org.snapshots.length - 1].org.orgId;
      for (const warning of org.drift?.warnings ?? []) this.warn(`${orgId}: ${warning}`);
    }
    this.logSuccess(messages.getMessage('info.written', [orgs.length, file]));
    return {
      file,
      orgs: orgs.map((org) => {
        const latest = org.snapshots[org.snapshots.length - 1];
        return {
          orgId: latest.org.orgId,
          snapshots: org.snapshots.length,
          coveragePercent: salesforceCoveragePercent(latest.summary),
          ...(org.drift ? { drifted: org.drift.drifted } : {}),
        };
      }),
    };
  }
}
