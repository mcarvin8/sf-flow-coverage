import { readFileSync } from 'node:fs';
import type { Connection } from '@salesforce/core';
import { type FlowActivations, readFlowActivations } from './activations.js';
import { readIsSandbox } from './flowSettings.js';
import { headCommit } from './git.js';
import { buildSnapshot, flowVersionAudit, type LedgerSnapshot, type SnapshotTrigger, writeSnapshot } from './ledger.js';
import { OrgCoverageSource } from './orgCoverageSource.js';
import { dataQuery, toolingQuery } from './toolingQuery.js';

const pjson = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
  name: string;
  version: string;
};

export type TakeSnapshotOptions = {
  connection: Connection;
  org: { orgId: string; username?: string };
  /** Where the ledger is; the snapshot goes in its `<orgId>` folder. */
  ledgerDir: string;
  /** The Salesforce DX project, for the git commit the snapshot records. */
  projectDir: string;
  trigger?: SnapshotTrigger;
  /** Read each Flow's content to fingerprint it, for drift. On unless false. */
  fingerprints?: boolean;
  /** Read who activated each Flow version from the Setup Audit Trail. On unless false. */
  activations?: boolean;
};

export type TakeSnapshotResult = {
  snapshot: LedgerSnapshot;
  /** The snapshot file's path. */
  file: string;
  /** Why activations couldn't be read, when they couldn't. The snapshot is saved without them. */
  activationsError?: string;
};

/** Reads the org's Flows and their coverage and saves them to the ledger, as `sf flowcov snapshot` does. */
export async function takeSnapshot(options: TakeSnapshotOptions): Promise<TakeSnapshotResult> {
  const { connection } = options;
  const query = toolingQuery(connection);
  let activations: FlowActivations | undefined;
  let activationsError: string | undefined;
  if (options.activations !== false) {
    try {
      activations = await readFlowActivations(dataQuery(connection));
    } catch (error) {
      activationsError = (error as Error).message;
    }
  }
  const snapshot = await buildSnapshot({
    source: new OrgCoverageSource(query),
    org: {
      ...options.org,
      instanceUrl: connection.instanceUrl,
      isSandbox: await readIsSandbox(dataQuery(connection)),
    },
    trigger: options.trigger ?? 'manual',
    tool: `${pjson.name}@${pjson.version}`,
    gitCommit: await headCommit(options.projectDir),
    versionAudit: flowVersionAudit(query),
    fingerprints: options.fingerprints !== false,
    activations,
  });
  const file = await writeSnapshot(options.ledgerDir, snapshot);
  return { snapshot, file, ...(activationsError ? { activationsError } : {}) };
}
