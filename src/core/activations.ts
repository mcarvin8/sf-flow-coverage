import type { DataQuery } from './flowSettings.js';

/** Who activated a Flow version and when, from the org's Setup Audit Trail. */
export type FlowActivation = {
  /** ISO 8601 time of the activation. */
  activatedAt: string;
  /** Name of the user who activated it, as the org reports the user's name today. */
  activatedBy?: string;
  /** Username of the person logged in as that user ("login as"), when one was. */
  activatedByDelegate?: string;
};

/** The latest activation of each Flow version, keyed by `activationKey`. */
export type FlowActivations = Map<string, FlowActivation>;

type AuditTrailRecord = {
  Action?: string | null;
  Display?: string | null;
  CreatedDate?: string | null;
  CreatedBy?: { Name?: string | null } | null;
  DelegateUser?: string | null;
};

/** Key for one version of one Flow: its unique name (without a namespace) and version number. */
export const activationKey = (uniqueName: string, versionNumber: number): string => `${uniqueName}#${versionNumber}`;

// `Activated flow version #2 "Label" for flow with Unique Name "Api_Name"`. Labels can contain
// quotes, so the unique name is read from the end.
const VERSION_ACTIVATED = /^Activated flow version #(\d+) ".*" for flow with Unique Name "([^"]+)"$/s;
// `Activated flow with Name "Label" and Unique Name "Api_Name"`: a new Flow created active, as version 1.
const FLOW_ACTIVATED = /^Activated flow with Name ".*" and Unique Name "([^"]+)"$/s;

/** The Flow version a Setup Audit Trail activation row is about, or undefined for other rows. */
export function parseActivation(display: string): { uniqueName: string; versionNumber: number } | undefined {
  const version = VERSION_ACTIVATED.exec(display);
  if (version) return { uniqueName: version[2], versionNumber: Number(version[1]) };
  const flow = FLOW_ACTIVATED.exec(display);
  return flow ? { uniqueName: flow[1], versionNumber: 1 } : undefined;
}

/**
 * Reads who activated each Flow version and when from the Setup Audit Trail, which Salesforce keeps
 * for 180 days and which needs the View Setup and Configuration permission. A version activated
 * more than once keeps its latest activation. Throws when the audit trail can't be read.
 */
export async function readFlowActivations(query: DataQuery): Promise<FlowActivations> {
  // Section can't be filtered in SOQL, so the activation actions are.
  const rows = await query<AuditTrailRecord>(
    "SELECT Action, Display, CreatedDate, CreatedBy.Name, DelegateUser FROM SetupAuditTrail WHERE Action IN ('activatedinteractiondefversion', 'activatedinteractiondefinition') ORDER BY CreatedDate",
  );
  const activations: FlowActivations = new Map();
  for (const row of rows) {
    const version = row.Display ? parseActivation(row.Display) : undefined;
    if (!version || !row.CreatedDate) continue;
    // Rows are oldest first, so a later activation of the same version replaces an earlier one.
    activations.set(activationKey(version.uniqueName, version.versionNumber), {
      activatedAt: new Date(row.CreatedDate).toISOString(),
      ...(row.CreatedBy?.Name ? { activatedBy: row.CreatedBy.Name } : {}),
      ...(row.DelegateUser ? { activatedByDelegate: row.DelegateUser } : {}),
    });
  }
  return activations;
}
